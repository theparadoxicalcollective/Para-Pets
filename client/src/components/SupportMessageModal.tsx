import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { X } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import ViewportModalPortal from "@/components/ViewportModalPortal";

/** The same Contact Support form is available from every realm menu. */
export default function SupportMessageModal({ user, onClose }: {
  user: { username: string; email?: string };
  onClose: () => void;
}) {
  const [supportSubject, setSupportSubject] = useState("");
  const [supportMessage, setSupportMessage] = useState("");
  const [supportSent, setSupportSent] = useState(false);
  const { toast } = useToast();
  const supportMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/support-message", {
      username: user.username,
      email: user.email,
      subject: supportSubject,
      message: supportMessage,
    }).then(r => r.json()),
    onSuccess: () => setSupportSent(true),
    onError: () => toast({ title: "Error", description: "Failed to send message. Please try again.", variant: "destructive" }),
  });

  return (
    <ViewportModalPortal>
    <div
      role="dialog"
      aria-modal="true"
      className="absolute inset-0 flex items-center justify-center px-5"
      style={{ background: "rgba(0,0,0,0.78)", backdropFilter: "blur(2px)" }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="relative w-full max-w-sm rounded-2xl px-5 py-6 flex flex-col gap-4 animate-slide-up"
        style={{
          background: "linear-gradient(160deg, rgba(12,48,32,0.99) 0%, rgba(4,28,19,0.99) 100%)",
          border: "1.5px solid rgba(212,160,23,0.45)",
          boxShadow: "0 0 50px rgba(212,160,23,0.1), 0 8px 32px rgba(0,0,0,0.7)",
          maxHeight: "calc(90*var(--vh))",
          overflowY: "auto",
        }}
      >
        <button
          data-testid="button-close-support-modal"
          onClick={() => onClose()}
          className="absolute top-3 right-3 w-7 h-7 rounded-full flex items-center justify-center transition-transform active:scale-90"
          style={{
            background: "rgba(13,52,34,0.9)",
            border: "1.5px solid rgba(212,160,23,0.35)",
            color: "rgba(212,160,23,0.8)",
            cursor: "pointer",
          }}
        >
          <X className="w-3.5 h-3.5" />
        </button>

        <p className="font-fantasy text-[#f0c040] text-base tracking-wider text-center pr-6">Contact Support</p>

        {supportSent ? (
          <div className="flex flex-col items-center gap-3 py-4">
            <p className="font-fantasy text-[#f3d790] text-sm tracking-wide text-center">Message sent!</p>
            <p className="font-fantasy text-[#d8c8a4] text-[11px] tracking-wide text-center leading-relaxed">
              Your message has been delivered to the admin team. We'll look into it soon!
            </p>
            <button
              data-testid="button-support-done"
              onClick={() => onClose()}
              className="mt-2 px-6 py-2 rounded-full font-fantasy text-xs tracking-widest transition-transform active:scale-95"
              style={{
                background: "linear-gradient(135deg, rgba(25,83,53,0.95) 0%, rgba(11,51,33,0.95) 100%)",
                border: "1px solid rgba(234,199,119,0.75)",
                color: "#ffe5a6",
                cursor: "pointer",
              }}
            >
              Done
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div>
              <label className="font-fantasy text-[#f0c040] text-[10px] tracking-widest block mb-1 ml-1 uppercase opacity-70">Subject</label>
              <input
                data-testid="input-support-subject"
                type="text"
                value={supportSubject}
                onChange={e => setSupportSubject(e.target.value)}
                disabled={supportMutation.isPending}
                placeholder="e.g. Bug report, Account help..."
                className="w-full px-3 py-2 rounded-lg font-sans text-sm text-[#1a0e04] placeholder-[#8a7060] outline-none disabled:opacity-60"
                style={{
                  background: "linear-gradient(135deg, #f5ead8 0%, #ecdec0 100%)",
                  border: "1.5px solid rgba(170,125,35,0.55)",
                  boxShadow: "inset 0 2px 4px rgba(0,0,0,0.15)",
                }}
              />
            </div>
            <div>
              <label className="font-fantasy text-[#f0c040] text-[10px] tracking-widest block mb-1 ml-1 uppercase opacity-70">Message</label>
              <textarea
                data-testid="input-support-message"
                value={supportMessage}
                onChange={e => setSupportMessage(e.target.value)}
                disabled={supportMutation.isPending}
                placeholder="Describe what you need help with..."
                rows={4}
                maxLength={2000}
                className="w-full px-3 py-2 rounded-lg font-sans text-sm text-[#1a0e04] placeholder-[#8a7060] outline-none disabled:opacity-60 resize-none"
                style={{
                  background: "linear-gradient(135deg, #f5ead8 0%, #ecdec0 100%)",
                  border: "1.5px solid rgba(170,125,35,0.55)",
                  boxShadow: "inset 0 2px 4px rgba(0,0,0,0.15)",
                }}
              />
              <p className="font-fantasy text-[#5a8870] text-[9px] tracking-wider text-right mt-0.5">{supportMessage.length}/2000</p>
            </div>
            <button
              data-testid="button-submit-support"
              onClick={() => supportMutation.mutate()}
              disabled={supportMutation.isPending || !supportSubject.trim() || !supportMessage.trim()}
              className="py-2.5 rounded-full font-fantasy text-xs tracking-widest transition-transform active:scale-95 disabled:opacity-50"
              style={{
                background: "linear-gradient(135deg, rgba(25,83,53,0.95) 0%, rgba(11,51,33,0.95) 100%)",
                border: "1px solid rgba(234,199,119,0.75)",
                color: "#ffe5a6",
                cursor: "pointer",
              }}
            >
              {supportMutation.isPending ? "Sending..." : "Send Message"}
            </button>
          </div>
        )}
      </div>
    </div>
    </ViewportModalPortal>
  );
}
