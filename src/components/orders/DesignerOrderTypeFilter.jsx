import { createElement, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Icons } from "../../utils/icons";
import "./DesignerOrderTypeFilter.css";

const ORDER_TYPE_OPTIONS = [
  { value: "normal", label: "Normal" },
  { value: "911", label: "911" },
];

export function DesignerQuickFilter({
  prefix,
  heading,
  description = "",
  options = [],
  value = "all",
  onChange,
  icon: Icon = Icons.FileText,
  scrollable = false,
  showClear = false,
  clearLabel = "Quitar filtro",
  clearValue = "all",
  viewportBounded = false,
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const panelRef = useRef(null);
  const panelId = useId();
  const selectedOption = options.find((option) => option.value === value);
  const selectedLabel = selectedOption?.triggerLabel || selectedOption?.label || "Todos";

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !viewportBounded) return undefined;

    const updatePlacement = () => {
      const trigger = triggerRef.current;
      const panel = panelRef.current;
      if (!trigger || !panel) return;

      const triggerRect = trigger.getBoundingClientRect();
      const panelRect = panel.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
      const padding = 16;
      const gap = 7;
      const panelWidth = panelRect.width || panel.offsetWidth;
      const panelHeight = panelRect.height || panel.offsetHeight;
      const minLeft = padding;
      const maxLeft = Math.max(minLeft, viewportWidth - padding - panelWidth);
      const left = Math.min(maxLeft, Math.max(minLeft, triggerRect.left));
      const availableBelow = viewportHeight - triggerRect.bottom - gap - padding;
      const availableAbove = triggerRect.top - gap - padding;
      const placement = panelHeight > availableBelow && availableAbove > availableBelow ? "above" : "below";
      const desiredTop = placement === "above"
        ? triggerRect.top - panelHeight - gap
        : triggerRect.bottom + gap;
      const maxTop = Math.max(padding, viewportHeight - padding - panelHeight);
      const top = Math.min(maxTop, Math.max(padding, desiredTop));

      panel.style.position = "fixed";
      panel.style.left = `${left}px`;
      panel.style.right = "auto";
      panel.style.top = `${top}px`;
      panel.style.bottom = "auto";
      panel.dataset.placement = placement;
    };

    updatePlacement();
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    document.addEventListener("scroll", updatePlacement, true);
    return () => {
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
      document.removeEventListener("scroll", updatePlacement, true);
    };
  }, [open, viewportBounded]);

  useEffect(() => {
    if (!open) return;
    const selectedButton = panelRef.current?.querySelector('[aria-pressed="true"]');
    (selectedButton || panelRef.current?.querySelector("[data-filter-value]"))?.focus();
  }, [open]);

  const selectOption = (nextValue) => {
    onChange?.(nextValue);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div className="pd-quick-filter" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`pd-quick-filter-trigger${value !== clearValue ? " is-active" : ""}`}
        aria-label={`${heading}: ${selectedLabel}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        title={`${prefix}: ${selectedLabel}`}
        onClick={() => setOpen((current) => !current)}
      >
        {createElement(Icon)}
        <span>{prefix}: {selectedLabel}</span>
        <Icons.ChevronDown />
      </button>

      {open && (
        <div
          ref={panelRef}
          className={`pd-quick-filter-popover${viewportBounded ? " is-viewport-bounded" : ""}`}
          id={panelId}
          role="dialog"
          aria-labelledby={`${panelId}-title`}
        >
          <div className="pd-quick-filter-heading">
            <strong id={`${panelId}-title`}>{heading}</strong>
            {description && <span>{description}</span>}
          </div>
          <div
            className={`pd-quick-filter-options${scrollable ? " is-scrollable" : ""}`}
            role="group"
            aria-label={heading}
          >
            {options.map((option) => (
              <button
                key={option.value}
                type="button"
                data-filter-value={option.value}
                className={`pd-quick-filter-option${value === option.value ? " is-selected" : ""}`}
                aria-pressed={value === option.value}
                title={option.label}
                onClick={() => selectOption(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
          {showClear && value !== clearValue && (
            <button type="button" className="pd-quick-filter-clear" onClick={() => selectOption(clearValue)}>
              {clearLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function DesignerOrderTypeFilter({ value = "all", onChange, viewportBounded = false }) {
  return (
    <DesignerQuickFilter
      prefix="Tipo"
      heading="Tipo de orden"
      description="Selecciona Normal o 911"
      options={ORDER_TYPE_OPTIONS}
      value={value}
      onChange={onChange}
      showClear
      viewportBounded={viewportBounded}
    />
  );
}
