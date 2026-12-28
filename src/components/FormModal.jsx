import { useEffect, useId, useState } from "react";
import { Button, Modal } from "@heroui/react";
import { clearFailure } from "../data.jsx";

// Modal with a form. submitLabel null: no save button, for picking from a list. onSubmit gets the form values as an object; numbers are converted for `numbers` keys.
export function FormModal({ isOpen, onClose, title, submitLabel = "Save", onSubmit, numbers = [], children, onDelete, canSubmit = true }) {
  const formId = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  useEffect(() => {
    if (!isOpen) return;
    setProblem(null);
    const t = setTimeout(() => document.getElementById(formId)?.querySelector("input")?.focus(), 50);
    return () => clearTimeout(t);
  }, [isOpen, formId]);
  const submit = async (e) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    for (const k of numbers) values[k] = values[k] === "" ? 0 : Number(values[k]);
    setBusy(true); setProblem(null);
    try { await onSubmit(values); onClose(); } catch (err) { clearFailure(); setProblem(err.message); } // stay open, with what was typed. A toast would cover Save finally { setBusy(false); }
  };
  return (
    <Modal>
      <Modal.Backdrop isOpen={isOpen} onOpenChange={(o) => !o && onClose()}>
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-md">
            <Modal.CloseTrigger />
            <Modal.Header><Modal.Heading>{title}</Modal.Heading></Modal.Header>
            <Modal.Body>
              <form id={formId} onSubmit={submit} className="flex flex-col gap-4">{children}</form>
              {problem && <p role="alert" ref={(el) => el?.scrollIntoView({ block: "nearest" })} className="mt-4 rounded-2xl bg-danger-soft text-danger-soft-foreground px-4 py-3 text-sm">{problem}</p>}
            </Modal.Body>
            <Modal.Footer className="flex justify-between">
              <div>{onDelete && <Button variant="danger-soft" onPress={async () => { if (await onDelete()) onClose(); }}>Delete</Button>}</div>
              <div className="flex gap-2">
                <Button variant="secondary" onPress={onClose}>Cancel</Button>
                {submitLabel && <Button type="submit" form={formId} isPending={busy} isDisabled={!canSubmit}>{submitLabel}</Button>}
              </div>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

// Open/close state for a modal that edits one record (null = closed, {} = new, row = edit).
export function useEditor() {
  const [editing, setEditing] = useState(null);
  return { editing, open: (row = {}) => setEditing(row), close: () => setEditing(null), isOpen: editing !== null };
}
