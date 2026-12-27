import { HOME } from "./demo.js";

// On every page of the demo
export const DemoBar = () => (
  <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl border border-border bg-surface px-4 py-3 text-sm">
    <span className="min-w-0 flex-1 basis-60"><b className="font-medium">This is a demo.</b> <span className="text-muted">Change anything you like: it stays in this browser</span></span>
    <a href={HOME} target="_blank" rel="noreferrer" className="button button--secondary button--sm">Get Homestead</a>
  </div>
);
