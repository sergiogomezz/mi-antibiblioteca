import { Children, isValidElement, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { moveOptionIndex, normalizeOptionText } from "./dropdownNavigation";

export type DropdownOption = {
  value: string;
  label: ReactNode;
  icon?: ReactNode;
  text?: string;
  disabled?: boolean;
};
type ValueChange = { target: { value: string } };
type DropdownProps = {
  value: string;
  onChange: (event: ValueChange) => void;
  options?: DropdownOption[];
  children?: ReactNode;
  disabled?: boolean;
  className?: string;
  "aria-label": string;
  triggerContent?: ReactNode;
};

function optionText(node: ReactNode): string {
  return Children.toArray(node).map((child) => isValidElement<{ children?: ReactNode }>(child)
    ? optionText(child.props.children) : String(child)).join("");
}
function Chevron() {
  return <svg className="dropdown-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

function ChoiceField({ options, value, onChange, disabled, className = "", label, triggerContent,
  editable = false, placeholder, maxLength, showOptionsLabel = "Show options" }: {
  options: DropdownOption[];
  value: string;
  onChange: (event: ValueChange) => void;
  disabled?: boolean;
  className?: string;
  label: string;
  triggerContent?: ReactNode;
  editable?: boolean;
  placeholder?: string;
  maxLength?: number;
  showOptionsLabel?: string;
}) {
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const control = useRef<HTMLButtonElement | HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const typeahead = useRef({ text: "", time: 0 });
  const selected = options.find((option) => option.value === value);
  const visible = editable && value ? options.filter((option) => normalizeOptionText(option.text ?? optionText(option.label)).includes(normalizeOptionText(value))) : options;
  const isOpen = open && !disabled && visible.length > 0;
  const portalTarget = root.current?.closest("dialog") ?? document.body;
  const light = !!root.current?.closest("dialog");

  function show() {
    const index = visible.findIndex((option) => option.value === value && !option.disabled);
    setActive(index >= 0 ? index : moveOptionIndex(visible, -1, 1));
    setOpen(true);
  }
  function choose(option: DropdownOption) {
    if (option.disabled) return;
    onChange({ target: { value: option.value } });
    setOpen(false);
    control.current?.focus();
  }
  useLayoutEffect(() => {
    if (!isOpen) return;
    const element = popup.current;
    if (!element) return;
    function position() {
      const anchor = root.current?.getBoundingClientRect();
      if (!anchor || !popup.current) return;
      const width = Math.min(Math.max(anchor.width, className.includes("locale") ? 180 : 230), window.innerWidth - 24);
      const below = window.innerHeight - anchor.bottom - 12;
      const above = anchor.top - 12;
      const naturalHeight = Math.min(popup.current.scrollHeight, 320);
      const upward = below < naturalHeight && above > below;
      const height = Math.max(40, Math.min(320, upward ? above - 8 : below - 8));
      Object.assign(popup.current.style, {
        width: `${width}px`, maxHeight: `${height}px`,
        left: `${Math.max(12, Math.min(anchor.left, window.innerWidth - width - 12))}px`,
        top: upward ? "auto" : `${anchor.bottom + 7}px`,
        bottom: upward ? `${window.innerHeight - anchor.top + 7}px` : "auto",
      });
      popup.current.dataset.side = upward ? "above" : "below";
    }
    // The popover top layer lets our own menu escape scroll containers and modal
    // clipping while keeping its DOM inside the current dialog for focus/inertness.
    if (typeof element.showPopover === "function") element.showPopover();
    else element.removeAttribute("popover");
    position();
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node) && !element?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", position);
    document.addEventListener("scroll", position, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", position);
      document.removeEventListener("scroll", position, true);
      if (typeof element.hidePopover === "function" && element.matches(":popover-open")) element.hidePopover();
    };
  }, [isOpen, visible.length, className]);
  useLayoutEffect(() => {
    if (isOpen && active >= 0) popup.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, isOpen]);

  function keyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape" && isOpen) {
      event.preventDefault(); event.stopPropagation(); setOpen(false); return;
    }
    if (event.key === "Tab") { setOpen(false); return; }
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      if (editable && !isOpen && ["Home", "End"].includes(event.key)) return;
      event.preventDefault();
      if (!isOpen) {
        show();
        if (event.key === "Home") setActive(moveOptionIndex(visible, -1, 1));
        if (event.key === "End") setActive(moveOptionIndex(visible, 0, -1));
      }
      else if (event.key === "Home") setActive(moveOptionIndex(visible, -1, 1));
      else if (event.key === "End") setActive(moveOptionIndex(visible, 0, -1));
      else setActive(moveOptionIndex(visible, active, event.key === "ArrowDown" ? 1 : -1));
      return;
    }
    if (event.key === "Enter" || (!editable && event.key === " ")) {
      if (isOpen && active >= 0 && visible[active]) {
        event.preventDefault(); choose(visible[active]);
      } else if (!editable) { event.preventDefault(); show(); }
      return;
    }
    if (!editable && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const now = Date.now();
      const text = (now - typeahead.current.time < 600 ? typeahead.current.text : "") + event.key;
      typeahead.current = { text, time: now };
      const index = visible.findIndex((option) => !option.disabled && normalizeOptionText(option.text ?? optionText(option.label)).startsWith(normalizeOptionText(text)));
      setOpen(true);
      if (index >= 0) setActive(index);
    }
  }
  const aria = {
    role: "combobox", "aria-label": label, "aria-haspopup": "listbox" as const,
    "aria-expanded": isOpen, "aria-controls": isOpen ? `${id}-list` : undefined,
    "aria-activedescendant": isOpen && active >= 0 ? `${id}-option-${active}` : undefined,
  };
  return <span className={`custom-dropdown ${editable ? "dropdown-editable" : ""} ${className}`} ref={root}>
    {editable ? <span className="dropdown-input-wrap">
      <input {...aria} aria-autocomplete="list" ref={(node) => { control.current = node; }} value={value}
        autoComplete="off" disabled={disabled} placeholder={placeholder} maxLength={maxLength}
        onFocus={show} onKeyDown={keyDown} onBlur={() => setOpen(false)}
        onChange={(event) => { onChange(event); setActive(-1); setOpen(true); }} />
      <button type="button" className="dropdown-input-arrow" aria-label={showOptionsLabel} disabled={disabled}
        onPointerDown={(event) => event.preventDefault()} onClick={() => { if (isOpen) setOpen(false); else { control.current?.focus(); show(); } }}><Chevron /></button>
    </span> : <button {...aria} className="dropdown-trigger" type="button" disabled={disabled}
      ref={(node) => { control.current = node; }} onClick={() => isOpen ? setOpen(false) : show()}
      onKeyDown={keyDown} onBlur={() => setOpen(false)}>
      <span className="dropdown-value">{triggerContent ?? <>{selected?.icon}<span>{selected?.label ?? value}</span></>}</span><Chevron />
    </button>}
    {isOpen && createPortal(<div className="dropdown-menu" data-tone={light ? "light" : "dark"} popover="manual"
      id={`${id}-list`} role="listbox" aria-label={label} ref={popup}>
      {visible.map((option, index) => <button type="button" role="option" tabIndex={-1}
        key={option.value} id={`${id}-option-${index}`} data-index={index} data-active={index === active}
        aria-selected={option.value === value} aria-disabled={option.disabled || undefined}
        className="dropdown-option" onPointerDown={(event) => event.preventDefault()}
        onPointerMove={(event) => { if (event.pointerType === "mouse") setActive(index); }} onClick={() => choose(option)}>
        {option.icon}<span className="dropdown-option-label">{option.label}</span>
        <span className="dropdown-check" aria-hidden="true">{option.value === value ? "✓" : ""}</span>
      </button>)}
    </div>, portalTarget)}
  </span>;
}

export function Dropdown({ options, children, "aria-label": label, ...props }: DropdownProps) {
  const entries = options ?? Children.toArray(children).filter(isValidElement).map((child) => {
    const option = child as React.ReactElement<{ value: string; children: ReactNode; disabled?: boolean }>;
    return { value: String(option.props.value), label: option.props.children, disabled: option.props.disabled };
  });
  return <ChoiceField {...props} label={label} options={entries} />;
}

export function SuggestionInput({ suggestions, "aria-label": label, ...props }: {
  suggestions: string[];
  "aria-label": string;
  value: string;
  onChange: (event: ValueChange) => void;
  placeholder?: string;
  maxLength?: number;
  disabled?: boolean;
  showOptionsLabel: string;
}) {
  return <ChoiceField {...props} label={label} editable options={suggestions.map((value) => ({ value, label: value }))} />;
}
