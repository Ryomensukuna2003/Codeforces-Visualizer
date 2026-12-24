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
  const input = useRef<HTMLInputElement | null>(null);
  const {
    myHandle,
    setUsername,
    setMyHandle,
    handleDialogMode: mode,
    openHandleDialog,
    UsernamePopupisopen,
    setUsernamePopupisopen,
  } = useUsernameStore();
  const { fetchData } = useStore() as {
    fetchData: (username: string) => void;
  };

  const close = () => {
    setTemp('');
    setError(false);
    setUsernamePopupisopen(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const handle = temp.trim();
    if (!handle) return;
    if (!HANDLE_RE.test(handle)) {
      setError(true);
      return;
    }
    if (mode === 'mine') setMyHandle(handle);
    else setUsername(handle);
    fetchData(handle);
    close();
  };

  const mine = mode === 'mine';

  return (
    <Dialog
      open={UsernamePopupisopen}
      onOpenChange={(open) => {
        if (!open) close();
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
          const el = opener.current;
          if (el && el.isConnected) el.focus();
          else document.getElementById('main')?.focus();
        }}
      >
        <DialogHeader>
          {/* Radix needs a title for the dialog to have an accessible name; the
              app calls this a handle everywhere else, so this does too. */}
          <DialogTitle>
            {mine ? 'Your handle' : 'Whose dossier?'}
          </DialogTitle>
          <DialogDescription id="username-dialog-description" className="text-meta text-muted-foreground">
            {mine
              ? 'Enter your Codeforces handle. This browser remembers it.'
              : `Enter any Codeforces handle.${myHandle ? ' Your own handle stays saved.' : ''}`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <div className="relative pb-4">
            <FloatingLabelInput
              id="floating-demo"
              ref={input}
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
          <button
            type="button"
            onClick={() => {
              openHandleDialog(mine ? 'view' : 'mine');
              input.current?.focus();
            }}
            className="text-meta text-muted-foreground underline underline-offset-4 max-md:min-h-[44px]"
          >
            {mine ? 'Look up someone else' : myHandle ? 'Change your handle' : 'Set your handle'}
          </button>
          <DialogFooter>
            <Button
              type="submit"
              className="mt-5 bg-primary text-primary-foreground max-md:min-h-[44px]"
            >
              {mine ? 'Save and open' : 'View dossier'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
