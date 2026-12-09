'use client';

import { PageHeader } from '@/components/layout/PageHeader';
import { useTickets } from '@/modules/support/tickets/hooks/useTickets';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { ArrowUpCircle, CheckCircle, MessageSquare, UserPlus, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { SupportTicket } from '@/modules/support/tickets/types';
import { useAuthStore } from '@/store/authStore';
import { StaffRole } from '@/types/role.types';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useQuery } from '@tanstack/react-query';
import { ticketsApi } from '@/modules/support/tickets/api';
import { useWorkflowOptions } from '@/lib/api/useWorkflowOptions';
import { getLocalizedText } from '@/lib/i18n/getLocalizedText';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';

export default function TicketsPage() {
  const { user } = useAuthStore();
  const { tickets, isLoading, updateStatus, escalateTicket, addReply, assignToMe, reassignTicket } =
    useTickets();
  const { data: employees = [] } = useQuery({
    queryKey: ['support-agents'],
    queryFn: ticketsApi.getAgents,
  });
  const { ticketCategories } = useWorkflowOptions();

  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const selectedTicket = tickets.find((t) => t.id === selectedTicketId) ?? null;
  const [replyText, setReplyText] = useState('');
  const [teamView, setTeamView] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  const [resolutionTicket, setResolutionTicket] = useState<{
    ticket: SupportTicket;
    status: 'RESOLVED' | 'CLOSED';
  } | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');

  if (isLoading || !user) return <div className="">Loading...</div>;

  const isLead =
    user.roles.includes(StaffRole.SUPPORT_LEAD) || user.roles.includes(StaffRole.SUPER_ADMIN);

  const filteredTickets = tickets.filter((ticket) => {
    if (categoryFilter !== 'ALL' && ticket.category !== categoryFilter) return false;
    if (isLead && teamView) return true;
    return !ticket.assignedTo || ticket.assignedToId === user.id;
  });

  const supportStaff = employees;

  const handleReply = async () => {
    if (selectedTicket && replyText.trim()) {
      try {
        await addReply({ id: selectedTicket.id, message: replyText });
      } catch {
        return;
      }
      setReplyText('');
      setSelectedTicketId(null);
    }
  };

  const handleStatusChange = (ticket: SupportTicket, status: 'RESOLVED' | 'CLOSED') => {
    setResolutionTicket({ ticket, status });
    setResolutionNote('');
  };

  const submitResolution = async () => {
    if (resolutionTicket && resolutionNote.trim()) {
      try {
        await updateStatus({
          id: resolutionTicket.ticket.id,
          status: resolutionTicket.status,
          resolutionNote,
        });
      } catch {
        return;
      }
      setResolutionTicket(null);
      setResolutionNote('');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Support Tickets"
        description="Manage customer and companion support inquiries, routing, and escalation."
        action={
          <div className="flex flex-wrap items-center gap-4">
            <Select value={categoryFilter} onValueChange={(val) => setCategoryFilter(val || 'ALL')}>
              <SelectTrigger className="w-[180px] bg-background">
                <SelectValue placeholder="Category Filter" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Categories</SelectItem>
                {ticketCategories
                  .filter((c) => c.active)
                  .map((cat) => (
                    <SelectItem key={cat.id} value={cat.code}>
                      {getLocalizedText(cat.label, 'en')}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            {isLead && (
              <div className="flex items-center space-x-2 bg-background p-2 border rounded-md">
                <Switch id="team-view" checked={teamView} onCheckedChange={setTeamView} />
                <Label htmlFor="team-view">Team View (All Tickets)</Label>
              </div>
            )}
          </div>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Ticket Queue</CardTitle>
          <CardDescription>View, reply, and escalate active tickets.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ticket ID</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Subject</TableHead>
                <TableHead>Assignment</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredTickets.map((ticket) => (
                <TableRow key={ticket.id}>
                  <TableCell className="font-medium text-xs font-mono">{ticket.id}</TableCell>
                  <TableCell>
                    <div className="font-medium">{ticket.userName}</div>
                    <Badge
                      variant={ticket.userType === 'COMPANION' ? 'default' : 'secondary'}
                      className="mt-1"
                    >
                      {ticket.userType}
                    </Badge>
                  </TableCell>
                  <TableCell className="max-w-[200px]">
                    <div className="truncate font-medium">{ticket.subject}</div>
                    <div className="text-xs text-muted-foreground mt-1">
                      Cat:{' '}
                      {ticketCategories.find((c) => c.code === ticket.category)
                        ? getLocalizedText(
                            ticketCategories.find((c) => c.code === ticket.category)!.label,
                            'en',
                          )
                        : ticket.category}{' '}
                      | Lvl: {ticket.escalationLevel}
                    </div>
                  </TableCell>
                  <TableCell>
                    {ticket.assignedTo ? (
                      <div className="text-sm font-medium">{ticket.assignedTo}</div>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          assignToMe({ id: ticket.id, staffName: user.name || 'Admin' })
                        }
                      >
                        <UserPlus className="h-4 w-4 mr-1" /> Assign to Me
                      </Button>
                    )}
                    {isLead && ticket.assignedTo && (
                      <div className="mt-2">
                        <Select
                          value={ticket.assignedToId ?? undefined}
                          onValueChange={(val) =>
                            reassignTicket({ id: ticket.id, newStaffName: val || '' })
                          }
                        >
                          <SelectTrigger className="h-7 text-xs">
                            <SelectValue placeholder="Reassign" />
                          </SelectTrigger>
                          <SelectContent>
                            {supportStaff.map((staff) => (
                              <SelectItem key={staff.id} value={staff.id}>
                                {staff.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        ticket.priority === 'URGENT' || ticket.priority === 'HIGH'
                          ? 'destructive'
                          : ticket.priority === 'MEDIUM'
                            ? 'default'
                            : 'secondary'
                      }
                    >
                      {ticket.priority}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        ticket.status === 'OPEN'
                          ? 'destructive'
                          : ticket.status === 'IN_PROGRESS'
                            ? 'default'
                            : 'secondary'
                      }
                    >
                      {ticket.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedTicketId(ticket.id)}
                        title="View & Reply"
                      >
                        <MessageSquare className="h-4 w-4 mr-1" /> View
                      </Button>
                      {ticket.status !== 'CLOSED' && ticket.status !== 'RESOLVED' ? (
                        <>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => escalateTicket(ticket.id)}
                            disabled={ticket.escalationLevel === 'L3'}
                            title="Escalate"
                          >
                            <ArrowUpCircle className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="default"
                            size="sm"
                            onClick={() => handleStatusChange(ticket, 'RESOLVED')}
                            title="Mark Resolved"
                          >
                            <CheckCircle className="h-4 w-4" />
                          </Button>
                        </>
                      ) : (
                        <>
                          {ticket.status === 'RESOLVED' && (
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => handleStatusChange(ticket, 'CLOSED')}
                              title="Close Ticket"
                            >
                              Close
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              void updateStatus({ id: ticket.id, status: 'OPEN' }).catch(() => {});
                            }}
                            title="Reopen Ticket"
                          >
                            <RefreshCw className="h-4 w-4 mr-1" /> Reopen
                          </Button>
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {filteredTickets.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    No tickets found in this view.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={!!selectedTicket} onOpenChange={(open) => !open && setSelectedTicketId(null)}>
        <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Ticket {selectedTicket?.id}</DialogTitle>
            <DialogDescription>{selectedTicket?.subject}</DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-4 p-4 bg-muted/20 rounded-md">
            {selectedTicket?.thread.map((msg, idx) => {
              const isStaff =
                msg.sender?.toUpperCase() === 'SUPPORT' ||
                msg.sender?.toUpperCase() === 'STAFF' ||
                msg.sender === 'Support' ||
                msg.senderType === 'STAFF' ||
                (msg.sender && msg.sender !== selectedTicket.userName);
              return (
                <div key={idx} className={`flex flex-col ${isStaff ? 'items-end' : 'items-start'}`}>
                  <div className="text-xs text-muted-foreground mb-1 font-medium">
                    {isStaff ? 'CoBuddy Support' : selectedTicket.userName || 'User'}
                  </div>
                  <div
                    className={`p-3 rounded-lg text-sm max-w-[80%] shadow-sm ${
                      isStaff ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'
                    }`}
                  >
                    {msg.message}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-4 space-y-4">
            <Textarea
              placeholder="Type your reply here..."
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => setSelectedTicketId(null)}>
                Close
              </Button>
              <Button onClick={handleReply} disabled={!replyText.trim()}>
                Send Reply
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!resolutionTicket} onOpenChange={(open) => !open && setResolutionTicket(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Provide Resolution Note</DialogTitle>
            <DialogDescription>
              A resolution note is required before this ticket can be{' '}
              {resolutionTicket?.status.toLowerCase()}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-4">
            <Textarea
              placeholder="Enter resolution details..."
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              required
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => setResolutionTicket(null)}>
                Cancel
              </Button>
              <Button onClick={submitResolution} disabled={!resolutionNote.trim()}>
                {resolutionTicket?.status === 'CLOSED' ? 'Close Ticket' : 'Resolve Ticket'}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
