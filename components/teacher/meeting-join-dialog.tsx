"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ExternalLinkIcon } from "lucide-react";

interface MeetingJoinDialogProps {
  meetingLink: string;
  children: React.ReactNode;
}

export function MeetingJoinDialog({ meetingLink, children }: MeetingJoinDialogProps) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        {children}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Join Meeting</DialogTitle>
          <DialogDescription>
            Click the button below to join the meeting for this section.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center space-x-2">
          <div className="grid flex-1 gap-2">
            <div className="h-4 w-full rounded-md bg-muted" />
            <div className="h-4 w-full rounded-md bg-muted" />
          </div>
        </div>
        <DialogFooter className="sm:justify-start">
          <Button asChild className="w-full">
            <a
              href={meetingLink}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2"
            >
              <ExternalLinkIcon className="h-4 w-4" />
              Join Meeting
            </a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
