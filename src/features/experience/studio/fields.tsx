"use client";

import { useId, type ReactNode } from "react";

// The plain fields of her studio, shared by its panels.

export function Text({
  label,
  value,
  onChange,
  multiline,
  maxLength,
  type = "text",
  placeholder,
  hint,
  rows = 3,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  rows?: number;
  /** Ready to type in, right after she asked for it (a new section). */
  autoFocus?: boolean;
  maxLength?: number;
  type?: "text" | "tel" | "email";
  placeholder?: string;
  /** Said under the field (why what she typed will not show). */
  hint?: string;
}) {
  const hintId = useId();
  const className =
    "w-full rounded-xl border border-black/10 bg-white px-3 text-[16px] outline-none focus:border-black/40";
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] text-black/55">{label}</span>
      {multiline ? (
        <textarea
          value={value}
          placeholder={placeholder}
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
          rows={rows}
          autoFocus={autoFocus}
          className={`${className} resize-none py-2.5`}
        />
      ) : (
        <input
          type={type}
          placeholder={placeholder}
          value={value}
          maxLength={maxLength}
          aria-describedby={hint ? hintId : undefined}
          autoComplete="off"
          onChange={(event) => onChange(event.target.value)}
          className={`${className} h-12`}
        />
      )}
      {hint ? (
        <span id={hintId} className="text-[12.5px] leading-snug text-[#B3261E]">
          {hint}
        </span>
      ) : null}
    </label>
  );
}

export function ColorRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex min-h-11 items-center justify-between gap-3">
      <span className="text-[14px]">{label}</span>
      <span className="flex items-center gap-2">
        <span className="font-mono text-[12px] text-black/60 uppercase">
          {value}
        </span>
        <input
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="size-11 cursor-pointer rounded-lg border border-black/10 bg-transparent p-0.5"
        />
      </span>
    </label>
  );
}

export function Chip({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`h-11 cursor-pointer rounded-full px-4 text-[13.5px] font-medium ${selected ? "bg-[#141414] text-white" : "bg-black/5"}`}
    >
      {children}
    </button>
  );
}

export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label}>
      <p className="text-[13px] text-black/55" aria-hidden="true">
        {label}
      </p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {options.map((option) => (
          <Chip
            key={option.id}
            selected={value === option.id}
            onClick={() => onChange(option.id)}
          >
            {option.label}
          </Chip>
        ))}
      </div>
    </div>
  );
}

export function SmallButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-11 cursor-pointer rounded-full bg-black/5 px-4 text-[13px] font-medium hover:bg-black/10"
    >
      {children}
    </button>
  );
}
