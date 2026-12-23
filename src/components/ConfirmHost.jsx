import { useEffect, useState } from "react";
import { TrashBin } from "@gravity-ui/icons";
import { AlertDialog, Button } from "@heroui/react";

// In-app delete confirmation. `await confirmDelete(title, body)` resolves true only if they press Delete.
// <ConfirmHost /> (mounted once in App) renders the dialog; this bridge lets any handler await it.
let openConfirm = null;
export const confirmDelete = (title, body, action = "Delete") =>
  openConfirm ? new Promise((resolve) => openConfirm({ title, body, action, resolve })) : Promise.resolve(window.confirm(title));

export function ConfirmHost() {
  const [req, setReq] = useState(null);
  useEffect(() => { openConfirm = setReq; return () => { openConfirm = null; }; }, []);
  const answer = (ok) => { req?.resolve(ok); setReq(null); };
  return (
    <AlertDialog.Backdrop isOpen={!!req} onOpenChange={(open) => !open && answer(false)} isKeyboardDismissDisabled={false}>
      <AlertDialog.Container>
        <AlertDialog.Dialog className="sm:max-w-[420px]">
          <AlertDialog.Header>
            <AlertDialog.Icon status="danger"><TrashBin className="size-5" /></AlertDialog.Icon>
            <AlertDialog.Heading>{req?.title}</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body>
            <p className="text-sm text-muted">{req?.body ? `${req.body} ` : ""}This can't be undone.</p>
          </AlertDialog.Body>
          <AlertDialog.Footer>
            <Button variant="secondary" onPress={() => answer(false)}>Cancel</Button>
            <Button variant="danger" onPress={() => answer(true)}>{req?.action}</Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
