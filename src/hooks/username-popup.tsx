'use client'

import { useRef, useState } from 'react';
import { HANDLE_RE } from '@/lib/analytics';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useStore } from '@/components/Providers/fetchAPI';
import { FloatingLabelInput } from '@/components/ui/floating-label-input';
import { useUsernameStore } from "@/components/Providers/contextProvider"; // Zustand store

export default function UsernamePopup() {
  const [temp, setTemp] = useState('');
  const [error, setError] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const { username, setUsername, UsernamePopupisopen, setUsernamePopupisopen } = useUsernameStore() as { username: string; setUsername: (username: string) => void; UsernamePopupisopen: boolean; setUsernamePopupisopen: (isOpen: boolean) => void; };
  const { fetchData } = useStore() as {
    fetchData: (username: string) => void;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const handle = temp.trim();
    if (!handle) return;
    if (!HANDLE_RE.test(handle)) {
      setError(true);
      return;
    }
    setUsername(handle);
    fetchData(handle);
    setUsernamePopupisopen(false);
  };

  // This dialog now has exactly one job: switching handles from the sidebar's
  // "Viewing" block. It used to double as the front door — forced open whenever
  // `username === ""` and undismissable in that state — which made a modal with
  // no close control the first thing every new visitor met. `/` renders the
  // landing page in that case instead, so there is always something behind this
  // to return to, and it is always dismissable.
  return (
    <Dialog
      open={UsernamePopupisopen}
      onOpenChange={(open) => {
        if (!open) {
          setError(false);
          setUsernamePopupisopen(false);
        }
      }}
    >
      <DialogContent
        dismissable
        className="sm:max-w-[425px] text-card-foreground mx-2"
        aria-describedby="username-dialog-description"
        onOpenAutoFocus={() => {
          opener.current = document.activeElement as HTMLElement | null;
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          opener.current?.focus();
        }}
      >
        <DialogHeader>
          {/* Radix needs a title for the dialog to have an accessible name; the
              app calls this a handle everywhere else, so this does too. */}
          <DialogTitle>
            Whose dossier?
          </DialogTitle>
          <DialogDescription id="username-dialog-description" className="text-meta text-muted-foreground">
            Enter a Codeforces handle.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <div className="relative pb-4">
            <FloatingLabelInput
              id="floating-demo"
              label="Handle"
              className="block caret-primary username-dialog-input max-md:min-h-[44px]"
              style={{ caretShape: "block" } as React.CSSProperties}
              type="text"
              value={temp}
              onChange={(e) => {
                setTemp(e.target.value);
                setError(false);
              }}
              aria-invalid={error || undefined}
              aria-describedby={error ? 'username-dialog-error' : undefined}
            />
            {error ? (
              <p id="username-dialog-error" role="alert" className="mt-2 text-meta text-alert">
                A handle has letters, digits, underscore, dot or hyphen, 24 characters at most.
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              type="submit"
              className="mt-5 bg-primary text-primary-foreground max-md:min-h-[44px]"
            >
              View dossier
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}