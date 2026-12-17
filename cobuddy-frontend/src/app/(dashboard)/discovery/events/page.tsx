'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/layout/PageHeader';
import { useEvents } from '@/modules/discovery/events/hooks/useEvents';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { CalendarDays, PauseCircle, PlayCircle } from 'lucide-react';
import { CityPicker } from '@/components/ui/city-picker';

export default function EventsPage() {
  const { events, isLoading, createEvent, isCreating, toggleEvent, togglingEventIds } = useEvents();
  const [isOpen, setIsOpen] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [formData, setFormData] = useState({
    cityId: '',
    title: '',
    description: '',
    imageUrl: '',
    linkedCategory: '',
    startDate: '',
    endDate: '',
  });
  const isValidHttpUrl = (value: string) => /^https?:\/\//i.test(value.trim());

  const resetForm = () =>
    setFormData({
      cityId: '',
      title: '',
      description: '',
      imageUrl: '',
      linkedCategory: '',
      startDate: '',
      endDate: '',
    });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedImageUrl = formData.imageUrl.trim();
    try {
      await createEvent({
        ...formData,
        imageUrl: trimmedImageUrl && isValidHttpUrl(trimmedImageUrl) ? trimmedImageUrl : undefined,
      });
    } catch {
      return;
    }
    setIsOpen(false);
    resetForm();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Special Events & Category Highlights"
        description="Manage promotional banners and featured categories on the customer app home screen."
        action={<Button onClick={() => setIsOpen(true)}>Create Event</Button>}
      />

      {isLoading ? (
        <div className="p-4">Loading Events...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 flex-1 overflow-auto pb-6">
          {events.map((evt) => (
            <Card
              key={evt.id}
              className={`flex flex-col ${evt.isActive ? 'border-primary' : 'opacity-70'}`}
            >
              <div className="h-36 bg-muted flex items-center justify-center rounded-t-md border-b relative overflow-hidden">
                {evt.imageUrl && isValidHttpUrl(evt.imageUrl) && !brokenImages[evt.id] ? (
                  <img
                    src={evt.imageUrl}
                    alt={`${evt.title} banner`}
                    className="w-full h-full object-cover"
                    onError={() => setBrokenImages((prev) => ({ ...prev, [evt.id]: true }))}
                  />
                ) : (
                  <span className="text-muted-foreground text-sm flex items-center gap-2 px-3 text-center">
                    <CalendarDays className="w-5 h-5 shrink-0" />
                    {evt.imageUrl && brokenImages[evt.id]
                      ? 'Banner failed to load'
                      : 'No banner image uploaded'}
                  </span>
                )}
                <Badge
                  variant={evt.isActive ? 'default' : 'secondary'}
                  className="absolute top-2 right-2"
                >
                  {evt.isActive ? 'Active' : 'Inactive'}
                </Badge>
              </div>
              <CardHeader>
                <CardTitle className="text-lg">{evt.title}</CardTitle>
                <CardDescription>
                  Category Link:{' '}
                  <span className="font-medium text-foreground">
                    {evt.linkedCategory || 'None'}
                  </span>
                </CardDescription>
              </CardHeader>
              <CardContent className="flex-1">
                <p className="text-sm text-muted-foreground">{evt.description}</p>
                <div className="mt-4 text-xs font-mono bg-muted p-2 rounded text-center">
                  {new Date(evt.startDate).toLocaleDateString()} -{' '}
                  {new Date(evt.endDate).toLocaleDateString()}
                </div>
              </CardContent>
              <CardFooter className="pt-0 justify-end">
                <Button
                  variant={evt.isActive ? 'outline' : 'default'}
                  disabled={togglingEventIds.has(evt.id)}
                  onClick={() => {
                    if (togglingEventIds.has(evt.id)) return;
                    toggleEvent({ id: evt.id, active: !evt.isActive });
                  }}
                  className="w-full"
                >
                  {togglingEventIds.has(evt.id) ? (
                    'Updating...'
                  ) : (
                    <>
                      {evt.isActive ? (
                        <PauseCircle className="w-4 h-4 mr-2" />
                      ) : (
                        <PlayCircle className="w-4 h-4 mr-2" />
                      )}
                      {evt.isActive ? 'Deactivate Event' : 'Activate Event'}
                    </>
                  )}
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open) {
            resetForm();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Special Event</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label htmlFor="event-city">City</Label>
              <CityPicker
                value={formData.cityId}
                onChange={(cityId) => setFormData((p) => ({ ...p, cityId }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="event-title">Event Title</Label>
              <Input
                id="event-title"
                placeholder="e.g. Valentine's Week"
                value={formData.title}
                onChange={(e) => setFormData((p) => ({ ...p, title: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="event-description">Description</Label>
              <Textarea
                id="event-description"
                placeholder="Short description for the banner..."
                value={formData.description}
                onChange={(e) => setFormData((p) => ({ ...p, description: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="event-banner-url">Banner Image URL (Optional)</Label>
              <Input
                id="event-banner-url"
                type="url"
                placeholder="https://example.com/banner.jpg"
                value={formData.imageUrl}
                onChange={(e) => setFormData((p) => ({ ...p, imageUrl: e.target.value }))}
              />
              {formData.imageUrl.trim() && isValidHttpUrl(formData.imageUrl) ? (
                <div className="h-24 rounded-md border overflow-hidden bg-muted">
                  <img
                    src={formData.imageUrl.trim()}
                    alt="Event banner preview"
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Paste an HTTPS banner URL to preview it before creating.
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="event-linked-category">Linked Category (Optional)</Label>
              <Input
                id="event-linked-category"
                placeholder="e.g. Dinner Dates"
                value={formData.linkedCategory}
                onChange={(e) => setFormData((p) => ({ ...p, linkedCategory: e.target.value }))}
              />
              <p className="text-xs text-muted-foreground">Clicking banner opens this category.</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="event-start-date">Start Date</Label>
                <Input
                  id="event-start-date"
                  type="date"
                  value={formData.startDate}
                  onChange={(e) => setFormData((p) => ({ ...p, startDate: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="event-end-date">End Date</Label>
                <Input
                  id="event-end-date"
                  type="date"
                  value={formData.endDate}
                  onChange={(e) => setFormData((p) => ({ ...p, endDate: e.target.value }))}
                  required
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isCreating}>
                Create Event
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
