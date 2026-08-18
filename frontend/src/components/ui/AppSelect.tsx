"use client";

import * as Select from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export type AppSelectOption = { value: string; label: string; disabled?: boolean };
const EMPTY_VALUE = "__APP_SELECT_EMPTY__";

export function AppSelect({ value, onValueChange, options, ariaLabel, placeholder = "请选择", className }: { value: string; onValueChange: (value: string) => void; options: AppSelectOption[]; ariaLabel: string; placeholder?: string; className?: string }) {
  return <Select.Root value={value || EMPTY_VALUE} onValueChange={(next) => onValueChange(next === EMPTY_VALUE ? "" : next)}>
    <Select.Trigger aria-label={ariaLabel} className={cn("group flex h-10 min-w-0 items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#081523] px-3 text-left text-sm text-slate-200 outline-none transition-colors hover:border-cyan-300/20 hover:bg-cyan-300/[0.035] focus-visible:ring-2 focus-visible:ring-cyan-300/30 data-[placeholder]:text-slate-500", className)}>
      <Select.Value placeholder={placeholder}/><Select.Icon><ChevronDown className="h-3.5 w-3.5 text-slate-500 transition-transform duration-150 group-data-[state=open]:rotate-180"/></Select.Icon>
    </Select.Trigger>
    <Select.Portal>
      <Select.Content position="popper" sideOffset={6} collisionPadding={10} className="z-[100] max-h-[min(360px,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border border-white/[0.1] bg-[#081523] text-slate-200 shadow-2xl shadow-black/50 duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:slide-out-to-top-1 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-1 data-[state=open]:zoom-in-95">
        <Select.Viewport className="p-1.5">{options.map((option) => <Select.Item key={option.value || EMPTY_VALUE} value={option.value || EMPTY_VALUE} disabled={option.disabled} className="relative flex h-10 cursor-default select-none items-center rounded-lg py-2 pl-3 pr-9 text-sm outline-none transition-colors data-[disabled]:opacity-35 data-[highlighted]:bg-cyan-300/10 data-[highlighted]:text-cyan-100 data-[state=checked]:bg-cyan-300/[0.08]">
          <Select.ItemText>{option.label}</Select.ItemText><Select.ItemIndicator className="absolute right-3 text-cyan-300"><Check className="h-3.5 w-3.5 animate-in fade-in zoom-in-75"/></Select.ItemIndicator>
        </Select.Item>)}</Select.Viewport>
      </Select.Content>
    </Select.Portal>
  </Select.Root>;
}
