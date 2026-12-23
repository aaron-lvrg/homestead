import { InfoTip } from "./InfoTip.jsx";

// description: the explanation, behind an ⓘ. meta: a short live fact that stays visible (a month, a count).
export function PageHeader({ title, description, meta, children }) {
  return (
    <div className="flex flex-col items-center text-center sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:text-left gap-4 mb-8">
      <div className="min-w-0">
        <h1 className="text-[32px] leading-[1.15] font-normal flex items-center justify-center sm:justify-start gap-1">
          {title}{description && <InfoTip label={`About ${title}`}>{description}</InfoTip>}
        </h1>
        {meta && <p className="text-muted mt-1 text-[15px]">{meta}</p>}
      </div>
      {children && <div className="page-actions flex sm:flex-wrap justify-center gap-2 w-full sm:w-auto [&>*]:flex-1 sm:[&>*]:flex-none">{children}</div>}
    </div>
  );
}
