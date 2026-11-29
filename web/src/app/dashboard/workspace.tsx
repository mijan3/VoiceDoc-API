"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  FIELD_TYPES,
  FIXED_SALES_FORM_DEFINITION,
  MAX_FORM_TITLE_LENGTH,
  isFormJsonSchema,
  parseFormDefinitionFromJsonSchema,
  slugifyFieldName,
  validateFormDefinition,
  type FormDefinition,
  type FormFieldDefinition,
  type FormFieldType,
  type ValidationIssue,
} from "@/lib/form-schema";

type FormVersionRow = {
  id: string;
  version: number;
  schema_json?: unknown;
  created_at?: string;
};

type FormRow = {
  id: string;
  title: string;
  created_at?: string;
  form_versions: FormVersionRow[];
};

type EntryRow = {
  id: string;
  form_version_id?: string;
  status: string;
  data: Record<string, unknown>;
  created_at?: string;
};

type AudioRow = {
  name: string;
  path: string;
};

type BuilderField = {
  id: string;
  name: string;
  nameTouched: boolean;
  label: string;
  type: FormFieldType;
  required: boolean;
  optionsText: string;
};

class ApiRequestError extends Error {
  issues: ValidationIssue[];

  constructor(message: string, issues: ValidationIssue[] = []) {
    super(message);
    this.issues = issues;
  }
}

async function api(path: string, options?: RequestInit) {
  const response = await fetch(path, { ...options, cache: "no-store" });
  const body = await response.json();
  if (!response.ok) {
    const issues = Array.isArray(body.errors)
      ? (body.errors as ValidationIssue[])
      : [];
    throw new ApiRequestError(body.error ?? "Request failed.", issues);
  }
  return body;
}

const FIELD_TYPE_LABELS: Record<FormFieldType, string> = {
  text: "Text (Bangla / English)",
  integer: "Integer (Whole number)",
  number: "Number (Decimal / BDT)",
  boolean: "Boolean (Yes / No)",
  enum: "Enumeration (Choices)",
  date: "Date (YYYY-MM-DD)",
  location: "Location (Area / Address)",
};

const button =
  "rounded bg-blue-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50";
const secondaryButton =
  "rounded border border-slate-400 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 disabled:opacity-50";
const dangerButton =
  "rounded border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-800 disabled:opacity-50";
const input = "w-full rounded border border-slate-400 p-2 text-sm";

function makeEmptyBuilderField(index: number): BuilderField {
  return {
    id: `field-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: `field_${index + 1}`,
    nameTouched: false,
    label: "",
    type: "text",
    required: false,
    optionsText: "",
  };
}

function definitionToBuilderFields(definition: FormDefinition): BuilderField[] {
  return definition.fields.map((field, index) => ({
    id: `field-${index}-${field.name}`,
    name: field.name,
    nameTouched: true,
    label: field.label,
    type: field.type,
    required: field.required,
    optionsText: field.options ? field.options.join(", ") : "",
  }));
}

export default function Workspace({ email }: { email: string }) {
  const router = useRouter();
  const [forms, setForms] = useState<FormRow[]>([]);
  const [entries, setEntries] = useState<EntryRow[]>([]);
  const [files, setFiles] = useState<AudioRow[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState("");

  // Form builder state
  const [editingForm, setEditingForm] = useState<{
    id: string;
    currentVersion: number;
  } | null>(null);
  const [builderTitle, setBuilderTitle] = useState("");
  const [builderFields, setBuilderFields] = useState<BuilderField[]>(() => [
    makeEmptyBuilderField(0),
  ]);
  const [builderErrors, setBuilderErrors] = useState<ValidationIssue[]>([]);

  // Dynamic entry state
  const [selectedVersionId, setSelectedVersionId] = useState("");
  const [entryValues, setEntryValues] = useState<
    Record<string, string | boolean>
  >({});
  const [entryErrors, setEntryErrors] = useState<ValidationIssue[]>([]);

  async function reload() {
    const [f, e, a] = await Promise.all([
      api("/api/forms"),
      api("/api/entries"),
      api("/api/audio"),
    ]);
    setForms(f.forms);
    setEntries(e.entries);
    setFiles(a.files);
  }

  useEffect(() => {
    let active = true;
    Promise.all([api("/api/forms"), api("/api/entries"), api("/api/audio")])
      .then(([f, e, a]) => {
        if (active) {
          setForms(f.forms);
          setEntries(e.entries);
          setFiles(a.files);
        }
      })
      .catch((error) => {
        if (active) setMessage(String(error.message));
      });
    return () => {
      active = false;
    };
  }, []);

  const allVersions = useMemo(
    () =>
      forms.flatMap((form) =>
        form.form_versions.map((ver) => ({
          formId: form.id,
          formTitle: form.title,
          versionId: ver.id,
          version: ver.version,
          schema_json: ver.schema_json,
        })),
      ),
    [forms],
  );

  const activeVersion = useMemo(() => {
    if (allVersions.length === 0) return null;
    return (
      allVersions.find((v) => v.versionId === selectedVersionId) ??
      allVersions[0]
    );
  }, [allVersions, selectedVersionId]);

  const activeEntryDefinition = useMemo<FormDefinition | null>(() => {
    if (!activeVersion) return null;
    if (isFormJsonSchema(activeVersion.schema_json)) {
      return parseFormDefinitionFromJsonSchema(
        activeVersion.schema_json,
        activeVersion.formTitle,
      );
    }
    return {
      ...FIXED_SALES_FORM_DEFINITION,
      title: activeVersion.formTitle,
    };
  }, [activeVersion]);

  const versionLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of allVersions) {
      map.set(item.versionId, `${item.formTitle} (v${item.version})`);
    }
    return map;
  }, [allVersions]);

  async function run(
    work: () => Promise<void>,
    onValidationError?: (issues: ValidationIssue[]) => void,
  ) {
    setBusy(true);
    setMessage("");
    try {
      await work();
    } catch (error) {
      if (error instanceof ApiRequestError && onValidationError) {
        onValidationError(error.issues);
      }
      setMessage(error instanceof Error ? error.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  function resetBuilderToCreate() {
    setEditingForm(null);
    setBuilderTitle("");
    setBuilderFields([makeEmptyBuilderField(0)]);
    setBuilderErrors([]);
  }

  function loadSalesTemplateIntoBuilder() {
    setEditingForm(null);
    setBuilderTitle(FIXED_SALES_FORM_DEFINITION.title);
    setBuilderFields(definitionToBuilderFields(FIXED_SALES_FORM_DEFINITION));
    setBuilderErrors([]);
    setMessage("Loaded Sales Entry template into the builder.");
  }

  function startEditingForm(form: FormRow) {
    const latest = form.form_versions[0];
    if (!latest) return;

    const definition = isFormJsonSchema(latest.schema_json)
      ? parseFormDefinitionFromJsonSchema(latest.schema_json, form.title)
      : { ...FIXED_SALES_FORM_DEFINITION, title: form.title };

    setEditingForm({ id: form.id, currentVersion: latest.version });
    setBuilderTitle(form.title);
    setBuilderFields(definitionToBuilderFields(definition));
    setBuilderErrors([]);
    setMessage(
      `Editing "${form.title}" (v${latest.version}). Saving will create v${latest.version + 1}.`,
    );
  }

  function updateBuilderField(
    id: string,
    patch: Partial<BuilderField>,
  ) {
    setBuilderFields((prev) =>
      prev.map((field, index) => {
        if (field.id !== id) return field;
        const next: BuilderField = { ...field, ...patch };
        if (patch.label !== undefined && !next.nameTouched) {
          next.name = slugifyFieldName(patch.label, index + 1);
        }
        return next;
      }),
    );
  }

  function addBuilderField() {
    setBuilderFields((prev) => [...prev, makeEmptyBuilderField(prev.length)]);
  }

  function removeBuilderField(id: string) {
    setBuilderFields((prev) =>
      prev.length <= 1 ? prev : prev.filter((field) => field.id !== id),
    );
  }

  function moveBuilderField(index: number, direction: -1 | 1) {
    setBuilderFields((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  }

  function submitFormBuilder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBuilderErrors([]);

    const candidateFields: FormFieldDefinition[] = builderFields.map(
      (field) => ({
        name: field.name.trim(),
        label: field.label.trim(),
        type: field.type,
        required: field.required,
        ...(field.type === "enum"
          ? {
              options: field.optionsText
                .split(",")
                .map((opt) => opt.trim())
                .filter((opt) => opt.length > 0),
            }
          : {}),
      }),
    );

    const validated = validateFormDefinition({
      title: builderTitle,
      fields: candidateFields,
    });

    if (!validated.success) {
      setBuilderErrors(validated.errors);
      setMessage(
        validated.errors[0]?.message ?? "Please fix the form errors below.",
      );
      return;
    }

    void run(async () => {
      if (editingForm) {
        const result = await api(`/api/forms/${editingForm.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(validated.data),
        });
        await reload();
        setSelectedVersionId(result.form_version_id);
        resetBuilderToCreate();
        setMessage(
          `Saved new version v${result.version} for "${validated.data.title}".`,
        );
      } else {
        const result = await api("/api/forms", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(validated.data),
        });
        await reload();
        setSelectedVersionId(result.form_version_id);
        resetBuilderToCreate();
        setMessage(`Created custom form "${validated.data.title}" (v1).`);
      }
    }, setBuilderErrors);
  }

  function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEntryErrors([]);

    if (!activeVersion || !activeEntryDefinition) {
      setMessage("Create or choose a form version first.");
      return;
    }

    const payloadData: Record<string, unknown> = {};
    const clientIssues: ValidationIssue[] = [];

    for (const field of activeEntryDefinition.fields) {
      const raw = entryValues[field.name];

      if (field.type === "boolean") {
        payloadData[field.name] = Boolean(raw);
        continue;
      }

      const strVal = typeof raw === "string" ? raw.trim() : "";
      if (strVal === "") {
        if (field.required) {
          clientIssues.push({
            field: field.name,
            message: `${field.label} is required.`,
          });
        }
        continue;
      }

      if (field.type === "integer") {
        const parsed = Number(strVal);
        if (!Number.isInteger(parsed)) {
          clientIssues.push({
            field: field.name,
            message: `${field.label} must be a whole number.`,
          });
          continue;
        }
        payloadData[field.name] = parsed;
      } else if (field.type === "number") {
        const parsed = Number(strVal);
        if (!Number.isFinite(parsed)) {
          clientIssues.push({
            field: field.name,
            message: `${field.label} must be a valid number.`,
          });
          continue;
        }
        payloadData[field.name] = parsed;
      } else {
        payloadData[field.name] = strVal;
      }
    }

    if (clientIssues.length > 0) {
      setEntryErrors(clientIssues);
      setMessage(clientIssues[0].message);
      return;
    }

    void run(async () => {
      await api("/api/entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          form_version_id: activeVersion.versionId,
          data: payloadData,
        }),
      });
      setEntryValues({});
      setEntryErrors([]);
      await reload();
      setMessage("Draft saved. It is not a confirmed entry.");
    }, setEntryErrors);
  }

  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    void run(async () => {
      await api("/api/audio", { method: "POST", body: fields });
      form.reset();
      await reload();
      setMessage("Audio uploaded privately.");
    });
  }

  return (
    <main className="mx-auto max-w-3xl space-y-8 p-6">
      <header className="space-y-3">
        <h1 className="text-3xl font-bold">VoiceDoc workspace</h1>
        <p>{email}</p>
        <button
          className={button}
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await api("/api/auth/signout", { method: "POST" });
              router.replace("/login");
              router.refresh();
            })
          }
        >
          Sign out
        </button>
      </header>

      <p role="status" className="rounded bg-slate-100 p-3 text-slate-900">
        {message || "Your private forms, drafts, and audio."}
      </p>

      <section className="space-y-4 rounded border border-slate-300 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">
            {editingForm
              ? `Edit form (creates v${editingForm.currentVersion + 1})`
              : "Custom form builder"}
          </h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={secondaryButton}
              disabled={busy}
              onClick={loadSalesTemplateIntoBuilder}
            >
              Load Sales template
            </button>
            {editingForm && (
              <button
                type="button"
                className={secondaryButton}
                disabled={busy}
                onClick={resetBuilderToCreate}
              >
                Cancel edit
              </button>
            )}
          </div>
        </div>

        <p className="text-sm text-slate-700">
          Define reusable forms in Bangla, English, or Banglish. Editing a form
          creates a new schema version without overwriting past entries.
        </p>

        {builderErrors.length > 0 && (
          <ul
            role="alert"
            className="list-disc space-y-1 rounded border border-red-300 bg-red-50 p-3 pl-7 text-sm text-red-900"
          >
            {builderErrors.map((err, idx) => (
              <li key={`${err.field}-${idx}`}>{err.message}</li>
            ))}
          </ul>
        )}

        <form className="space-y-4" onSubmit={submitFormBuilder}>
          <label className="block space-y-1 text-sm font-medium">
            <span>Form title</span>
            <input
              name="title"
              className={input}
              value={builderTitle}
              onChange={(e) => setBuilderTitle(e.target.value)}
              placeholder="e.g. দৈনিক বিক্রয় / Daily Sales / Stock Log"
              required
              maxLength={MAX_FORM_TITLE_LENGTH}
            />
          </label>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">
                Fields ({builderFields.length})
              </span>
              <button
                type="button"
                className={secondaryButton}
                disabled={busy || builderFields.length >= 50}
                onClick={addBuilderField}
              >
                + Add field
              </button>
            </div>

            {builderFields.map((field, index) => (
              <div
                key={field.id}
                className="space-y-3 rounded border border-slate-300 bg-slate-50 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Field #{index + 1}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      className={secondaryButton}
                      disabled={busy || index === 0}
                      onClick={() => moveBuilderField(index, -1)}
                      aria-label={`Move field ${index + 1} up`}
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      className={secondaryButton}
                      disabled={busy || index === builderFields.length - 1}
                      onClick={() => moveBuilderField(index, 1)}
                      aria-label={`Move field ${index + 1} down`}
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      className={dangerButton}
                      disabled={busy || builderFields.length <= 1}
                      onClick={() => removeBuilderField(field.id)}
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Field label (Unicode / Bangla / English)</span>
                    <input
                      className={input}
                      value={field.label}
                      onChange={(e) =>
                        updateBuilderField(field.id, { label: e.target.value })
                      }
                      placeholder="e.g. ক্রেতার নাম / Customer Name"
                      required
                      maxLength={100}
                    />
                  </label>

                  <label className="block space-y-1 text-xs font-medium">
                    <span>Field key (lowercase_snake_case)</span>
                    <input
                      className={input}
                      value={field.name}
                      onChange={(e) =>
                        updateBuilderField(field.id, {
                          name: e.target.value,
                          nameTouched: true,
                        })
                      }
                      placeholder="customer_name"
                      required
                      maxLength={64}
                    />
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Field type</span>
                    <select
                      className={input}
                      value={field.type}
                      onChange={(e) =>
                        updateBuilderField(field.id, {
                          type: e.target.value as FormFieldType,
                        })
                      }
                    >
                      {FIELD_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {FIELD_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex items-center gap-2 pt-5 text-sm">
                    <input
                      type="checkbox"
                      checked={field.required}
                      onChange={(e) =>
                        updateBuilderField(field.id, {
                          required: e.target.checked,
                        })
                      }
                    />
                    <span>Required field</span>
                  </label>
                </div>

                {field.type === "enum" && (
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Choices (comma-separated, at least 2)</span>
                    <input
                      className={input}
                      value={field.optionsText}
                      onChange={(e) =>
                        updateBuilderField(field.id, {
                          optionsText: e.target.value,
                        })
                      }
                      placeholder="Paid, Unpaid, Partial"
                      required
                    />
                  </label>
                )}
              </div>
            ))}
          </div>

          <button className={button} disabled={busy}>
            {editingForm
              ? `Publish version v${editingForm.currentVersion + 1}`
              : "Create custom form"}
          </button>
        </form>

        {forms.length > 0 && (
          <div className="space-y-2 border-t border-slate-200 pt-3">
            <h3 className="text-sm font-semibold">Your saved forms</h3>
            <ul className="space-y-2">
              {forms.map((f) => {
                const latest = f.form_versions[0];
                return (
                  <li
                    key={f.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 p-2.5 text-sm"
                  >
                    <div>
                      <span className="font-medium">{f.title}</span>{" "}
                      {latest && (
                        <span className="rounded bg-slate-200 px-2 py-0.5 text-xs">
                          latest: v{latest.version} ({f.form_versions.length}{" "}
                          {f.form_versions.length === 1 ? "version" : "versions"})
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      className={secondaryButton}
                      disabled={busy || !latest}
                      onClick={() => startEditingForm(f)}
                    >
                      Edit / New version
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      <section className="space-y-3 rounded border border-slate-300 p-4">
        <h2 className="text-xl font-semibold">Save a draft entry</h2>
        <p className="text-sm text-slate-700">
          Generated from the selected form&apos;s JSON Schema. Entries stay as
          unconfirmed drafts until explicit confirmation is added.
        </p>

        {entryErrors.length > 0 && (
          <ul
            role="alert"
            className="list-disc space-y-1 rounded border border-red-300 bg-red-50 p-3 pl-7 text-sm text-red-900"
          >
            {entryErrors.map((err, idx) => (
              <li key={`${err.field}-${idx}`}>{err.message}</li>
            ))}
          </ul>
        )}

        <form className="space-y-3" onSubmit={saveDraft}>
          <label className="block space-y-1 text-sm font-medium">
            <span>Form &amp; version</span>
            <select
              name="version"
              className={input}
              value={activeVersion?.versionId ?? ""}
              onChange={(e) => {
                setSelectedVersionId(e.target.value);
                setEntryValues({});
                setEntryErrors([]);
              }}
              required
            >
              {allVersions.length === 0 ? (
                <option value="">Create a form first</option>
              ) : (
                allVersions.map((v) => (
                  <option key={v.versionId} value={v.versionId}>
                    {v.formTitle} (v{v.version})
                  </option>
                ))
              )}
            </select>
          </label>

          {activeEntryDefinition &&
            activeEntryDefinition.fields.map((field) => {
              const currentValue = entryValues[field.name];

              if (field.type === "boolean") {
                return (
                  <label
                    key={field.name}
                    className="flex items-center gap-2 text-sm font-medium"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(currentValue)}
                      onChange={(e) =>
                        setEntryValues((prev) => ({
                          ...prev,
                          [field.name]: e.target.checked,
                        }))
                      }
                    />
                    <span>
                      {field.label}
                      {field.required ? " *" : ""}
                    </span>
                  </label>
                );
              }

              if (field.type === "enum") {
                return (
                  <label
                    key={field.name}
                    className="block space-y-1 text-sm font-medium"
                  >
                    <span>
                      {field.label}
                      {field.required ? " *" : ""}
                    </span>
                    <select
                      className={input}
                      value={typeof currentValue === "string" ? currentValue : ""}
                      onChange={(e) =>
                        setEntryValues((prev) => ({
                          ...prev,
                          [field.name]: e.target.value,
                        }))
                      }
                      required={field.required}
                    >
                      <option value="">Select {field.label}</option>
                      {(field.options ?? []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              }

              const inputType =
                field.type === "integer" || field.type === "number"
                  ? "number"
                  : field.type === "date"
                    ? "date"
                    : "text";

              const step =
                field.type === "integer"
                  ? "1"
                  : field.type === "number"
                    ? "any"
                    : undefined;

              const placeholder =
                field.type === "location"
                  ? "e.g. মিরপুর ১০, ঢাকা / Mirpur 10, Dhaka"
                  : undefined;

              return (
                <label
                  key={field.name}
                  className="block space-y-1 text-sm font-medium"
                >
                  <span>
                    {field.label}
                    {field.required ? " *" : ""}
                  </span>
                  <input
                    className={input}
                    type={inputType}
                    step={step}
                    placeholder={placeholder}
                    value={typeof currentValue === "string" ? currentValue : ""}
                    onChange={(e) =>
                      setEntryValues((prev) => ({
                        ...prev,
                        [field.name]: e.target.value,
                      }))
                    }
                    required={field.required}
                  />
                </label>
              );
            })}

          <button className={button} disabled={busy || !activeVersion}>
            Save draft
          </button>
        </form>

        <ul className="space-y-2">
          {entries.map((e) => (
            <li className="rounded border p-3" key={e.id}>
              <div className="mb-1 flex items-center justify-between text-xs text-slate-600">
                <strong className="uppercase text-slate-900">{e.status}</strong>
                {e.form_version_id && versionLabelById.get(e.form_version_id) && (
                  <span>{versionLabelById.get(e.form_version_id)}</span>
                )}
              </div>
              <pre className="overflow-auto text-sm">
                {JSON.stringify(e.data, null, 2)}
              </pre>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3 rounded border border-slate-300 p-4">
        <h2 className="text-xl font-semibold">Private audio</h2>
        <form className="space-y-3" onSubmit={upload}>
          <label className="block space-y-1 text-sm font-medium">
            <span>Audio, up to 2 MiB</span>
            <input
              className={input}
              type="file"
              name="audio"
              accept=".wav,.mp3,.ogg,.webm"
              required
            />
          </label>
          <button className={button} disabled={busy}>
            Upload
          </button>
        </form>
        <ul className="space-y-3">
          {files.map((f) => (
            <li key={f.path} className="space-x-3">
              <span className="break-all">{f.name}</span>
              <button
                className={button}
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const result = await api("/api/audio/url", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ path: f.path }),
                    });
                    setUrl(result.url);
                  })
                }
              >
                Play
              </button>
              <button
                className={button}
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await api("/api/audio", {
                      method: "DELETE",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ path: f.path }),
                    });
                    setUrl("");
                    await reload();
                  })
                }
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
        {url && <audio key={url} src={url} controls />}
      </section>
    </main>
  );
}