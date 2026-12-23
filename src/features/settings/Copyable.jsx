import { Copy } from "@gravity-ui/icons";
import { Button, toast } from "@heroui/react";

export function Copyable({ label, text }) {
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast("Copied"); }
    catch { toast.danger("Couldn't copy here. Select the text and copy it instead"); } // the clipboard needs HTTPS
  };
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm text-muted">{label}</span>
      <div className="flex items-start gap-2">
        <code className="flex-1 min-w-0 rounded-xl bg-default px-3 py-2.5 text-sm break-all select-all">{text}</code>
        <Button isIconOnly size="sm" variant="ghost" aria-label={`Copy ${label}`} onPress={copy}><Copy className="size-4" /></Button>
      </div>
    </div>
  );
}
