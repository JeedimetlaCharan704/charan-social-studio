import React from "react";

export type AutoDMXIconProps = {
  className?: string;
};

export type AutoDMXLogoProps = {
  variant?: "icon" | "wordmark" | "horizontal" | "full";
  className?: string;
  showTagline?: boolean;
};

export function AutoDMXIcon({ className = "w-7 h-7" }: AutoDMXIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="28"
        height="28"
        rx="8"
        className="fill-neutral-900 stroke-neutral-800 dark:fill-white dark:stroke-neutral-200"
      />
      <path
        d="M19.5 10.8A5.5 5.5 0 1 0 19.5 21.2"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        className="text-white dark:text-neutral-950"
      />
      <circle cx="20.5" cy="16" r="2" className="fill-emerald-400" />
    </svg>
  );
}

export function AutoDMXLogo({
  variant = "horizontal",
  className = "",
  showTagline = false,
}: AutoDMXLogoProps) {
  if (variant === "icon") {
    return <AutoDMXIcon className={className || "w-7 h-7"} />;
  }

  if (variant === "wordmark") {
    return (
      <span
        className={`text-[1.05rem] font-semibold tracking-tight text-neutral-900 dark:text-white ${className}`}
      >
        Charan{" "}
        <span className="font-normal text-neutral-500 dark:text-neutral-400">
          Social Studio
        </span>
      </span>
    );
  }

  if (variant === "full") {
    return (
      <div className={`flex flex-col items-center text-center ${className}`}>
        <AutoDMXIcon className="h-14 w-14 drop-shadow-sm" />
        <div className="mt-3.5 text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
          Charan{" "}
          <span className="font-normal text-neutral-500 dark:text-neutral-400">
            Social Studio
          </span>
        </div>
        {showTagline && (
          <p className="mt-1 text-xs font-medium tracking-wide text-neutral-500 dark:text-neutral-400">
            Safe Creator Automation · @charan_.exe_
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <AutoDMXIcon className="h-7 w-7 shrink-0" />
      <span className="text-[1rem] font-semibold tracking-tight text-neutral-900 dark:text-white">
        Charan{" "}
        <span className="font-normal text-neutral-500 dark:text-neutral-400">
          Studio
        </span>
      </span>
    </div>
  );
}
