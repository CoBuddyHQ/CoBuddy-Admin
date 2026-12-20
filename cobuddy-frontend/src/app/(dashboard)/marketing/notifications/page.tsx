'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/layout/PageHeader';
import { useNotifications } from '@/modules/marketing/notifications/hooks/useNotifications';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAuthStore } from '@/store/authStore';
import { StaffRole } from '@/types/role.types';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import axios from '@/lib/api/client';
import { Send } from 'lucide-react';
import { useWorkflowOptions } from '@/lib/api/useWorkflowOptions';
import { getLocalizedText } from '@/lib/i18n/getLocalizedText';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { CityPicker } from '@/components/ui/city-picker';
import type { PushNotification } from '@/modules/marketing/notifications/types';

const FALLBACK_CATEGORIES = [
  { code: 'PROMOTION', label: { en: 'Promotions & Offers' } },
  { code: 'SYSTEM', label: { en: 'System Announcement' } },
  { code: 'SAFETY', label: { en: 'Safety Alert' } },
  { code: 'POLICY', label: { en: 'Policy Update' } },
  { code: 'REMINDER', label: { en: 'Reminder' } },
  { code: 'GENERAL', label: { en: 'General' } },
];

function localTime(value: string) {
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export default function NotificationsPage() {
  const user = useAuthStore((s) => s.user);
  const scoped =
    user &&
    !user.roles.includes(StaffRole.SUPER_ADMIN) &&
    (user.roles.includes(StaffRole.CITY_OPS_MANAGER) || !!user.cityScope?.length);
  const [search, setSearch] = useState('');
  const [visibility, setVisibility] = useState('all');
  const { data: cities } = useQuery({
    queryKey: ['workflow-cities'],
    queryFn: async () =>
      (
        await axios.get<{ data: { id: string; name: { en?: string }; state: string }[] }>(
          '/admin-options/cities',
        )
      ).data.data,
  });
  const audience = (n: PushNotification) =>
    n.targetAudience === 'CITY_SPECIFIC'
      ? 'Customers in ' +
        (cities?.find((c) => c.id === n.targetCity)?.name.en || n.targetCity || 'unspecified city')
      : n.targetAudience === 'COMPANIONS'
        ? 'Companions'
        : n.targetAudience === 'CUSTOMERS'
          ? 'Customers'
          : 'Customers and companions';
  const expired = (n: PushNotification) => !!n.expiresAt && Date.parse(n.expiresAt) <= checkedAt;

  const {
    notifications,
    checkedAt,
    config,
    isLoading,
    createNotification,
    isCreating,
    sendNow,
    sending,
    updateAnnouncement,
    isUpdating,
    setPublished,
    isChangingPublication,
  } = useNotifications();
  const { notificationCategories, isLoading: isMasterDataLoading } = useWorkflowOptions();
  const categories =
    notificationCategories && notificationCategories.length > 0
      ? notificationCategories
      : FALLBACK_CATEGORIES;
  const [isOpen, setIsOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<PushNotification | null>(null);
  const [formData, setFormData] = useState({
    title: '',
    message: '',
    category: '',
    targetAudience: scoped ? 'CITY_SPECIFIC' : 'ALL',
    targetCity: '',
    status: 'DRAFT',
    scheduledFor: '',
    expiresAt: '',
  });

  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !formData.title.trim() ||
      !formData.message.trim() ||
      !formData.category ||
      (formData.targetAudience === 'CITY_SPECIFIC' && !formData.targetCity)
    ) {
      toast.error('Provide a title, message, category and the selected audience.');
      return;
    }
    const scheduled = !editingAnnouncement && formData.status === 'SCHEDULED';
    const sendTime = scheduled ? Date.parse(formData.scheduledFor) : Date.now();
    if (
      scheduled &&
      (!config?.schedulingEnabled || !config.deliveryConfigured || !(sendTime > Date.now()))
    ) {
      toast.error('Choose an available future delivery time.');
      return;
    }
    if (formData.expiresAt && !(Date.parse(formData.expiresAt) > sendTime)) {
      toast.error('Expiry must be later than publication and delivery.');
      return;
    }

    try {
      const content = {
        title: formData.title,
        message: formData.message,
        category: formData.category,
        targetAudience: formData.targetAudience as PushNotification['targetAudience'],
        targetCity: formData.targetAudience === 'CITY_SPECIFIC' ? formData.targetCity : undefined,
        expiresAt:
          editingAnnouncement?.expiresAt &&
          localTime(editingAnnouncement.expiresAt) === formData.expiresAt
            ? editingAnnouncement.expiresAt
            : formData.expiresAt
              ? new Date(formData.expiresAt).toISOString()
              : null,
      };
      if (editingAnnouncement) {
        await updateAnnouncement({ id: editingAnnouncement.id, announcement: content });
      } else {
        await createNotification({
          ...content,
          status: formData.status as any,
          scheduledFor: formData.status === 'SCHEDULED' ? formData.scheduledFor : undefined,
        });
      }
    } catch {
      return;
    }
    setIsOpen(false);
    setEditingAnnouncement(null);
    setFormData({
      title: '',
      message: '',
      category: '',
      targetAudience: scoped ? 'CITY_SPECIFIC' : 'ALL',
      targetCity: '',
      status: 'DRAFT',
      scheduledFor: '',
      expiresAt: '',
    });
  };

  const editAnnouncement = (announcement: PushNotification) => {
    setEditingAnnouncement(announcement);
    setFormData({
      title: announcement.title,
      message: announcement.message,
      category: announcement.category,
      targetAudience: announcement.targetAudience,
      targetCity: announcement.targetCity || '',
      status: announcement.status === 'SCHEDULED' ? 'SCHEDULED' : 'DRAFT',
      scheduledFor: announcement.scheduledFor ? localTime(announcement.scheduledFor) : '',
      expiresAt: announcement.expiresAt ? localTime(announcement.expiresAt) : '',
    });
    setIsOpen(true);
  };

  const filteredNotifications = notifications.filter(
    (n) =>
      (categoryFilter === 'ALL' || n.category === categoryFilter) &&
      (visibility === 'all' ||
        visibility === (expired(n) ? 'expired' : n.isPublished ? 'published' : 'unpublished')) &&
      [n.title, n.message, audience(n)]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );

  const getCategoryLabel = (code: string) => {
    const cat = categories.find((c) => c.code === code);
    return cat ? getLocalizedText(cat.label, 'en') : code;
  };

  if (isLoading || isMasterDataLoading) return <div className="">Loading...</div>;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Push Notifications & Triggers"
        description="Publish in-app campaigns separately from push delivery. City campaigns appear for eligible customers only."
        action={
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-muted-foreground">Filter by Category:</span>
              <Select
                value={categoryFilter}
                onValueChange={(val) => setCategoryFilter(val as string)}
              >
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Categories</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {getLocalizedText(c.label, 'en')}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              onClick={() => {
                setEditingAnnouncement(null);
                setFormData({
                  title: '',
                  message: '',
                  category: '',
                  targetAudience: scoped ? 'CITY_SPECIFIC' : 'ALL',
                  targetCity: '',
                  status: 'DRAFT',
                  scheduledFor: '',
                  expiresAt: '',
                });
                setIsOpen(true);
              }}
            >
              New Announcement
            </Button>
          </div>
        }
      />

      <Tabs defaultValue="announcements" className="space-y-6 flex-1 flex flex-col min-h-0">
        <TabsList>
          <TabsTrigger value="announcements">Announcements</TabsTrigger>
          <TabsTrigger value="triggers">System Triggers</TabsTrigger>
        </TabsList>

        <TabsContent value="announcements" className="flex-1 overflow-auto min-h-0">
          <div className="space-y-4 pb-6">
            <div className="flex flex-wrap gap-3">
              <Input
                aria-label="Search campaigns"
                placeholder="Search title, message or audience"
                className="min-w-40 flex-1"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                className="rounded-md border bg-background px-3 py-2 text-sm"
                aria-label="Campaign visibility"
                value={visibility}
                onChange={(e) => setVisibility(e.target.value)}
              >
                <option value="all">All campaigns</option>
                <option value="published">Published</option>
                <option value="unpublished">Unpublished</option>
                <option value="expired">Expired</option>
              </select>
            </div>
            {filteredNotifications.length === 0 && (
              <p role="status" className="rounded-xl border p-8 text-center">
                No matching campaigns.
              </p>
            )}
            {filteredNotifications.map((n) => (
              <article key={n.id} className="space-y-3 rounded-xl border bg-card p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={n.isPublished && !expired(n) ? 'default' : 'outline'}>
                    {expired(n) ? 'Expired' : n.isPublished ? 'Published' : 'Not published'}
                  </Badge>
                  <span className="text-sm text-muted-foreground">
                    {getCategoryLabel(n.category)} · {audience(n)}
                  </span>
                </div>
                <h2 className="break-words text-lg font-semibold">{n.title}</h2>
                <p className="whitespace-pre-wrap break-words text-sm">{n.message}</p>
                <div className="flex flex-wrap justify-between gap-2 text-sm text-muted-foreground">
                  <p>
                    In app ·{' '}
                    {n.expiresAt
                      ? 'Expires ' + new Date(n.expiresAt).toLocaleString()
                      : 'No expiry'}
                  </p>
                  <p>
                    Push · {n.status}{' '}
                    {n.status === 'SENT' && n.sentAt
                      ? new Date(n.sentAt).toLocaleString()
                      : n.status === 'SCHEDULED' && n.scheduledFor
                        ? new Date(n.scheduledFor).toLocaleString()
                        : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={n.status === 'QUEUED' || n.status === 'SENDING' || isUpdating}
                    onClick={() => editAnnouncement(n)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={
                      isChangingPublication ||
                      (!n.isPublished &&
                        (expired(n) || (n.targetAudience === 'CITY_SPECIFIC' && !n.targetCity)))
                    }
                    onClick={() => {
                      if (
                        window.confirm(
                          (n.isPublished ? 'Unpublish ' : 'Publish ') +
                            n.title +
                            ' for ' +
                            audience(n) +
                            '?',
                        )
                      )
                        setPublished({ id: n.id, isPublished: !n.isPublished });
                    }}
                  >
                    {n.isPublished ? 'Unpublish' : 'Publish in app'}
                  </Button>
                  {(n.status === 'DRAFT' || n.status === 'SCHEDULED') && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={sending || !config?.deliveryConfigured || expired(n)}
                      onClick={() => {
                        if (window.confirm('Send this broadcast to its selected audience?'))
                          sendNow(n.id);
                      }}
                    >
                      <Send className="w-4 h-4 mr-2" /> Send push
                    </Button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="triggers" className="flex-1 overflow-auto min-h-0">
          <Card>
            <CardHeader>
              <CardTitle>Notification delivery</CardTitle>
              <CardDescription>
                {config?.deliveryConfigured
                  ? 'Delivery is configured. Broadcast status reflects provider acceptance.'
                  : 'Delivery is not configured yet. You can save drafts; ask your administrator to connect a delivery provider.'}
              </CardDescription>
            </CardHeader>
            <CardContent>Credentials are managed on the server.</CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open) {
            setEditingAnnouncement(null);
            setFormData({
              title: '',
              message: '',
              category: '',
              targetAudience: scoped ? 'CITY_SPECIFIC' : 'ALL',
              targetCity: '',
              status: 'DRAFT',
              scheduledFor: '',
              expiresAt: '',
            });
          }
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingAnnouncement ? 'Edit Announcement' : 'Compose Announcement'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label htmlFor="campaign-title">Title</Label>
              <Input
                id="campaign-title"
                placeholder="Message title"
                value={formData.title}
                onChange={(e) => setFormData((p) => ({ ...p, title: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="campaign-body">Message</Label>
              <Textarea
                id="campaign-body"
                placeholder="Type your message here..."
                value={formData.message}
                onChange={(e) => setFormData((p) => ({ ...p, message: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-2">
              <Label>Category</Label>
              <Select
                value={formData.category}
                onValueChange={(v) => setFormData((p) => ({ ...p, category: v as string }))}
                required
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select Category" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {getLocalizedText(c.label, 'en')}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Target Audience</Label>
              <Select
                value={formData.targetAudience}
                onValueChange={(v) => setFormData((p) => ({ ...p, targetAudience: v as string }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {!scoped && (
                    <>
                      <SelectItem value="ALL">All Users</SelectItem>
                      <SelectItem value="CUSTOMERS">Customers Only</SelectItem>
                      <SelectItem value="COMPANIONS">Companions Only</SelectItem>
                    </>
                  )}
                  <SelectItem value="CITY_SPECIFIC">City Specific</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {formData.targetAudience === 'CITY_SPECIFIC' && (
              <div className="space-y-2">
                <Label>City</Label>
                <CityPicker
                  value={formData.targetCity}
                  onChange={(targetCity) => setFormData((p) => ({ ...p, targetCity }))}
                />
              </div>
            )}
            <div className="space-y-2">
              <Label>Expire at (optional)</Label>
              <Input
                type="datetime-local"
                aria-label="Campaign expiry"
                value={formData.expiresAt}
                onChange={(e) => setFormData((p) => ({ ...p, expiresAt: e.target.value }))}
              />
            </div>
            {!editingAnnouncement && (
              <div className="space-y-2 border-t pt-4">
                <Label>Send Options</Label>
                <Select
                  value={formData.status}
                  onValueChange={(v) => setFormData((p) => ({ ...p, status: v as string }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DRAFT">Save as Draft</SelectItem>
                    <SelectItem
                      value="SCHEDULED"
                      disabled={!config?.deliveryConfigured || !config.schedulingEnabled}
                    >
                      Schedule for Later
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {!editingAnnouncement && formData.status === 'SCHEDULED' && (
              <div className="space-y-2">
                <Label>Schedule Time</Label>
                <Input
                  type="datetime-local"
                  value={formData.scheduledFor}
                  onChange={(e) => setFormData((p) => ({ ...p, scheduledFor: e.target.value }))}
                  required
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isCreating || isUpdating}>
                {isUpdating ? 'Updating...' : 'Save'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
