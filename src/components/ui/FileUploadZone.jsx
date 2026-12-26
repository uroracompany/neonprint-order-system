import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Icons } from "../../utils/icons";
import { adminApiFetch } from "../../utils/adminApi";
import { getAcceptForMode, validateFilesForMode } from "../../utils/fileValidation";
import "./FileUploadZone.css";

const ERROR_AUTO_DISMISS_MS = 10000;

const DRAGGED_URL_ERROR = "No se pudo importar el archivo arrastrado desde otra pestaña. Si el sitio lo bloquea, descarga la imagen y arrástrala desde tu dispositivo.";

const extractImageUrlFromHtml = (html = "") => {
  if (!html) return "";
  const match = String(html).match(/<img[^>]+src=["']([^"']+)["']/i);
  return match?.[1] || "";
};

const getDraggedUrl = (dataTransfer) => {
  const uriList = dataTransfer?.getData?.("text/uri-list")
    ?.split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("#"));
  if (uriList) return uriList;

  const htmlImageUrl = extractImageUrlFromHtml(dataTransfer?.getData?.("text/html"));
  if (htmlImageUrl) return htmlImageUrl;

  const plainText = dataTransfer?.getData?.("text/plain")?.trim();
  return /^(https?:|data:image\/|blob:)/i.test(plainText || "") ? plainText : "";
};

const getFilesFromDataTransferItems = (items) => (
  Array.from(items || [])
    .map((item) => (item?.kind === "file" ? item.getAsFile?.() : null))
    .filter(Boolean)
);

// Real files only (not links, text or in-page drags). Used by the optional wide drop scope.
const hasFileDrag = (dataTransfer) => Array.from(dataTransfer?.types || []).includes("Files");

const base64ToBlob = (base64, contentType) => {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: contentType });
};

const importRemoteFileFromDraggedUrl = async (url, mode) => {
  const { response, result } = await adminApiFetch("/api/files", { action: "import-url", url, mode });
  if (!response.ok) throw new Error(result?.error || DRAGGED_URL_ERROR);
  if (!result?.base64 || !result?.fileName) throw new Error(DRAGGED_URL_ERROR);

  const contentType = result.contentType || "application/octet-stream";
  return new File([base64ToBlob(result.base64, contentType)], result.fileName, { type: contentType });
};

export default function FileUploadZone({
  mode = "attachment",
  multiple = false,
  replaceMode = false,
  buttonLabel,
  hint,
  accept,
  disabled = false,
  variant = "standard",
  onFilesAccepted,
  onError,
  externalError,
  externalErrorKey,
  className = "",
  maxFiles,
  existingCount = 0,
  inputRef: externalInputRef,
  required = false,
  doubleClickToSelect = false,
  dropScopeRef,
  onScopeDragChange,
  // Images or files pasted anywhere in the same window, except while writing.
  pasteAnywhere = false,
  // What it shows, or a function that draws it and gets { isDragging }.
  children = null,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
  ariaInvalid = false,
}) {
  const inputId = useId();
  const inputRef = useRef(null);
  const zoneRef = useRef(null);
  const errorTimerRef = useRef(null);
  const [isFocused, setIsFocused] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [localError, setLocalError] = useState("");
  const [scopeDragOver, setScopeDragOver] = useState(false);
  const scopeHandlersRef = useRef({});

  const label = buttonLabel || (mode === "image" ? "Subir imagen" : "Subir archivos");
  const Icon = mode === "image" ? Icons.Image : Icons.Upload;
  const isCompact = variant === "compact";
  // The children bring their own look and their own button.
  const isPlain = variant === "plain";
  const isHiddenPicker = className.split(/\s+/).includes("file-upload-zone--hidden-picker");
  const isPickerAvailable = doubleClickToSelect && !isHiddenPicker;

  useEffect(() => () => {
    if (errorTimerRef.current) {
      window.clearTimeout(errorTimerRef.current);
    }
  }, []);

  const clearZoneError = () => {
    if (errorTimerRef.current) {
      window.clearTimeout(errorTimerRef.current);
      errorTimerRef.current = null;
    }
    setLocalError("");
  };

  const setZoneError = useCallback((message) => {
    if (errorTimerRef.current) {
      window.clearTimeout(errorTimerRef.current);
    }

    setLocalError(message);
    errorTimerRef.current = window.setTimeout(() => {
      setLocalError("");
      errorTimerRef.current = null;
    }, ERROR_AUTO_DISMISS_MS);
  }, []);

  const showError = (error, source = "drop") => {
    const message = error instanceof Error ? error.message : String(error || DRAGGED_URL_ERROR);
    setZoneError(message);
    onError?.(message, { source });
  };

  useEffect(() => {
    if (externalError) {
      setZoneError(externalError);
    }
  }, [externalError, externalErrorKey, setZoneError]);

  const handleFiles = (fileList, source) => {
    if (disabled) return;
    const validation = validateFilesForMode(fileList, {
      mode,
      multiple,
      maxFiles,
      existingCount,
    });

    if (!validation.valid) {
      showError(validation.error, source);
      return;
    }

    clearZoneError();
    const acceptedFiles = replaceMode ? validation.files.slice(0, 1) : validation.files;
    const context = {
      source,
      showError: (error) => showError(error, source),
    };

    try {
      const result = onFilesAccepted?.(acceptedFiles, context);
      if (result && typeof result.catch === "function") {
        result.catch((error) => showError(error, source));
      }
    } catch (error) {
      showError(error, source);
    }
  };

  const handleDropFiles = async (dataTransfer) => {
    const itemFiles = getFilesFromDataTransferItems(dataTransfer?.items);
    const directFiles = dataTransfer?.files?.length ? Array.from(dataTransfer.files) : [];
    const files = directFiles.length ? directFiles : itemFiles;

    if (files.length) {
      handleFiles(files, "drop");
      return;
    }

    const draggedUrl = getDraggedUrl(dataTransfer);
    if (!draggedUrl) {
      showError("No se detectó un archivo válido en el elemento arrastrado.", "drop");
      return;
    }

    try {
      const draggedFile = await importRemoteFileFromDraggedUrl(draggedUrl, mode);
      handleFiles([draggedFile], "drop");
    } catch (error) {
      showError(error, "drop");
    }
  };

  // Keep the latest callbacks for the native listeners below, which are registered once per scope element.
  useEffect(() => {
    scopeHandlersRef.current = { handleDropFiles, handleFiles, onScopeDragChange };
  });

  useEffect(() => {
    if (!pasteAnywhere || disabled) return undefined;
    const onPaste = (event) => {
      const { target, clipboardData } = event;
      const frame = zoneRef.current?.closest('[role="dialog"]') || null;
      const topWindow = [...document.querySelectorAll('[role="dialog"]')].at(-1) || null;
      const isWriting = target instanceof Element && target.closest("input, textarea");
      // The body gets the paste when the button that had the focus is gone: it is for the window on top. A zone of the page
      // itself takes it only while no window is open.
      const isForThisWindow = frame ? frame.contains(target) || (target === document.body && topWindow === frame) : !topWindow;
      // A page that is covered by another one stays mounted, but what is pasted is for the one on top.
      const isCovered = Boolean(zoneRef.current?.closest("[inert]"));
      if (event.defaultPrevented || isWriting || isCovered || !isForThisWindow || !clipboardData?.files?.length) return;
      event.preventDefault();
      scopeHandlersRef.current.handleFiles(clipboardData.files, "paste");
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [disabled, pasteAnywhere]);

  // Optional wider drop area (e.g. a whole tab): real files dropped anywhere inside `dropScopeRef` are handled like a
  // drop on this zone (same validation, same onFilesAccepted). Native listeners are used because the scope is an
  // ancestor element outside this component's own React handlers.
  useEffect(() => {
    const scope = dropScopeRef?.current;
    if (!scope || disabled) return undefined;

    let active = false;
    const setActive = (next) => {
      if (active === next) return;
      active = next;
      setScopeDragOver(next);
      scopeHandlersRef.current.onScopeDragChange?.(next);
    };
    // Another zone inside the scope takes its own drops.
    const belongsElsewhere = (target) => target instanceof Element && (
      Boolean(target.closest('input[type="file"]'))
      || ![null, zoneRef.current].includes(target.closest(".file-upload-zone"))
    );

    const onDragEnterOrOver = (event) => {
      if (!hasFileDrag(event.dataTransfer)) return;
      if (belongsElsewhere(event.target)) {
        setActive(false);
        return;
      }
      event.preventDefault();
      setActive(true);
    };
    const onDragLeave = (event) => {
      if (!scope.contains(event.relatedTarget)) setActive(false);
    };
    const onDrop = (event) => {
      setActive(false);
      if (!hasFileDrag(event.dataTransfer) || belongsElsewhere(event.target)) return;
      // Always cancel the default so the browser never opens the dropped file in the tab.
      event.preventDefault();
      // A drop on the zone itself is handled by its own React handlers: do not process it twice.
      if (zoneRef.current?.contains(event.target)) return;
      scopeHandlersRef.current.handleDropFiles?.(event.dataTransfer);
    };

    scope.addEventListener("dragenter", onDragEnterOrOver);
    scope.addEventListener("dragover", onDragEnterOrOver);
    scope.addEventListener("dragleave", onDragLeave);
    scope.addEventListener("drop", onDrop);
    return () => {
      scope.removeEventListener("dragenter", onDragEnterOrOver);
      scope.removeEventListener("dragover", onDragEnterOrOver);
      scope.removeEventListener("dragleave", onDragLeave);
      scope.removeEventListener("drop", onDrop);
      setActive(false);
    };
  }, [dropScopeRef, disabled]);

  const openPicker = () => {
    if (disabled) return;
    if (inputRef.current) {
      inputRef.current.value = "";
      inputRef.current.click();
    }
  };

  const classes = [
    "file-upload-zone",
    `file-upload-zone--${variant}`,
    isFocused ? "is-focused" : "",
    dragOver ? "is-drag-over" : "",
    scopeDragOver ? "is-scope-drag-over" : "",
    disabled ? "is-disabled" : "",
    localError ? "is-error" : "",
    className,
  ].filter(Boolean).join(" ");

  return (
    <div
      ref={zoneRef}
      className={classes}
      tabIndex={disabled || isHiddenPicker || isPlain ? -1 : 0}
      role={isPickerAvailable ? "button" : "group"}
      aria-label={ariaLabel || label}
      aria-disabled={disabled || undefined}
      aria-invalid={ariaInvalid || undefined}
      aria-hidden={isHiddenPicker && !localError ? true : undefined}
      aria-required={required && !isPickerAvailable ? true : undefined}
      aria-describedby={ariaDescribedBy}
      onClick={(event) => {
        if (event.target === inputRef.current) return;
        if (disabled || isHiddenPicker || isPlain) return;
        zoneRef.current?.focus();
      }}
      onDoubleClick={() => {
        if (!isPickerAvailable || disabled) return;
        openPicker();
      }}
      onKeyDown={(event) => {
        if (!isPickerAvailable || disabled) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openPicker();
        }
      }}
      onFocus={() => setIsFocused(true)}
      onBlur={() => {
        setIsFocused(false);
        setDragOver(false);
      }}
      onPaste={(event) => {
        const files = event.clipboardData?.files;
        if (files?.length) {
          event.preventDefault();
          handleFiles(files, "paste");
        } else if (isPlain && !disabled) {
          showError(mode === "image" ? "Lo que copiaste no es una imagen." : "Lo que copiaste no es un archivo.", "paste");
        }
      }}
      onDragOver={(event) => {
        if (disabled) return;
        event.preventDefault();
        if (!isPlain) zoneRef.current?.focus();
        setDragOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setDragOver(false);
      }}
      onDrop={(event) => {
        if (disabled) return;
        event.preventDefault();
        setDragOver(false);
        handleDropFiles(event.dataTransfer);
      }}
    >
      <input
        id={inputId}
        ref={(node) => {
          inputRef.current = node;
          if (typeof externalInputRef === "function") externalInputRef(node);
          else if (externalInputRef) externalInputRef.current = node;
        }}
        type="file"
        multiple={multiple}
        accept={accept || getAcceptForMode(mode)}
        disabled={disabled}
        required={required}
        aria-describedby={ariaDescribedBy}
        onChange={(event) => {
          handleFiles(event.target.files, "picker");
          event.target.value = "";
        }}
      />
      {(typeof children === "function" ? children({ isDragging: dragOver || scopeDragOver }) : children) || (
        <>
          {!isCompact && <div className="file-upload-zone__icon"><Icon /></div>}
          <button
            type="button"
            className="file-upload-zone__button"
            tabIndex={isHiddenPicker ? -1 : undefined}
            disabled={disabled}
            aria-describedby={ariaDescribedBy}
            onClick={(event) => {
              event.stopPropagation();
              openPicker();
            }}
          >
            {isCompact && <Icon aria-hidden="true" />}
            {label}
          </button>
          {hint && <span className="file-upload-zone__hint">{hint}</span>}
        </>
      )}
      {localError && (
        <span className="file-upload-zone__error" role={isHiddenPicker ? "alert" : undefined}>
          {localError}
        </span>
      )}
    </div>
  );
}
