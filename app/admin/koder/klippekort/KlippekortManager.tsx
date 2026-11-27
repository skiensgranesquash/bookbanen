"use client";

import { useEffect, useState, type FormEvent } from "react";
import styles from "../../admin.module.css";
import AdminNav from "../../AdminNav";
import KoderTabs from "../KoderTabs";

interface KlippekortPackage {
  id: string;
  quantity: number;
  priceOre: number;
}

interface KlippekortBatch {
  id: string;
  name: string;
  active: boolean;
  startDate: string;
  endDate: string;
  packages: KlippekortPackage[];
  createdAt: string;
}

interface PackageFormRow {
  quantity: string;
  priceKr: string;
}

interface BatchFormState {
  name: string;
  active: boolean;
  startDate: string;
  endDate: string;
  packages: PackageFormRow[];
}

const DEFAULT_PACKAGES: PackageFormRow[] = [
  { quantity: "5", priceKr: "175" },
  { quantity: "10", priceKr: "350" },
];

const EMPTY_FORM: BatchFormState = { name: "", active: false, startDate: "", endDate: "", packages: DEFAULT_PACKAGES };

function formatKr(ore: number): string {
  return (ore / 100).toLocaleString("nb-NO", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function toBatchForm(b: KlippekortBatch): BatchFormState {
  return {
    name: b.name,
    active: b.active,
    startDate: b.startDate,
    endDate: b.endDate,
    packages: b.packages.map((p) => ({ quantity: String(p.quantity), priceKr: formatKr(p.priceOre) })),
  };
}

function packagesPayload(form: BatchFormState): Array<{ quantity: number; priceOre: number }> | null {
  const result: Array<{ quantity: number; priceOre: number }> = [];
  for (const row of form.packages) {
    const quantity = Number(row.quantity.replace(",", "."));
    const priceKr = Number(row.priceKr.replace(",", "."));
    if (!Number.isInteger(quantity) || quantity < 1) return null;
    if (!Number.isFinite(priceKr) || priceKr < 0) return null;
    result.push({ quantity, priceOre: Math.round(priceKr * 100) });
  }
  return result.length > 0 ? result : null;
}

/**
 * "Klippekort" – underfane under Koder (se app/admin/koder/KoderTabs.tsx).
 * Admin setter opp én eller flere navngitte perioder (f.eks. "Klippekort 2027
 * (1. halvår)"), hver med sin egen gyldighetsperiode (startDate/endDate – kun
 * ett halvår av gangen tilbys foreløpig, så admin velger datoene selv) og
 * egne fritt konfigurerbare pakker (antall kamper + pris, forhåndsutfylt med
 * 5/175 og 10/350, men fritt redigerbart) – se KlippekortBatch i
 * lib/db/types.ts. Selve kjøps-/innløsningsflyten for kundene ligger i
 * app/klippekort/ og i app/BookingCalendar.tsx.
 */
export default function KlippekortManager() {
  const [batches, setBatches] = useState<KlippekortBatch[]>([]);
  const [loading, setLoading] = useState(true);

  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState<BatchFormState>(EMPTY_FORM);
  const [createMessage, setCreateMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingCreate, setSavingCreate] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<BatchFormState>(EMPTY_FORM);
  const [editMessage, setEditMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  async function loadBatches() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/klippekort-batches", { cache: "no-store" });
      const data = (await res.json()) as { batches: KlippekortBatch[] };
      setBatches(data.batches ?? []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBatches();
  }, []);

  function addPackageRow(setForm: (fn: (f: BatchFormState) => BatchFormState) => void) {
    setForm((f) => ({ ...f, packages: [...f.packages, { quantity: "", priceKr: "" }] }));
  }

  function removePackageRow(setForm: (fn: (f: BatchFormState) => BatchFormState) => void, index: number) {
    setForm((f) => ({ ...f, packages: f.packages.filter((_, i) => i !== index) }));
  }

  function updatePackageRow(
    setForm: (fn: (f: BatchFormState) => BatchFormState) => void,
    index: number,
    patch: Partial<PackageFormRow>
  ) {
    setForm((f) => ({ ...f, packages: f.packages.map((row, i) => (i === index ? { ...row, ...patch } : row)) }));
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (createForm.name.trim().length < 2) {
      setCreateMessage({ ok: false, text: "Navn må være minst 2 tegn." });
      return;
    }
    if (!createForm.startDate || !createForm.endDate) {
      setCreateMessage({ ok: false, text: "Fyll ut både start- og sluttdato." });
      return;
    }
    if (createForm.endDate < createForm.startDate) {
      setCreateMessage({ ok: false, text: "Sluttdato kan ikke være før startdato." });
      return;
    }
    const packages = packagesPayload(createForm);
    if (!packages) {
      setCreateMessage({
        ok: false,
        text: "Hver pakke må ha et gyldig antall kamper (heltall, minst 1) og en gyldig pris.",
      });
      return;
    }

    setSavingCreate(true);
    setCreateMessage(null);
    try {
      const res = await fetch("/api/admin/klippekort-batches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: createForm.name.trim(),
          active: createForm.active,
          startDate: createForm.startDate,
          endDate: createForm.endDate,
          packages,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setCreateMessage({ ok: false, text: data.error ?? "Kunne ikke opprette perioden." });
        return;
      }
      setCreateForm(EMPTY_FORM);
      setCreating(false);
      setCreateMessage(null);
      await loadBatches();
    } catch {
      setCreateMessage({ ok: false, text: "Kunne ikke opprette perioden akkurat nå." });
    } finally {
      setSavingCreate(false);
    }
  }

  function startEdit(b: KlippekortBatch) {
    setEditingId(b.id);
    setEditForm(toBatchForm(b));
    setEditMessage(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditMessage(null);
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingId) return;
    if (editForm.name.trim().length < 2) {
      setEditMessage({ ok: false, text: "Navn må være minst 2 tegn." });
      return;
    }
    if (!editForm.startDate || !editForm.endDate) {
      setEditMessage({ ok: false, text: "Fyll ut både start- og sluttdato." });
      return;
    }
    if (editForm.endDate < editForm.startDate) {
      setEditMessage({ ok: false, text: "Sluttdato kan ikke være før startdato." });
      return;
    }
    const packages = packagesPayload(editForm);
    if (!packages) {
      setEditMessage({
        ok: false,
        text: "Hver pakke må ha et gyldig antall kamper (heltall, minst 1) og en gyldig pris.",
      });
      return;
    }

    setSavingEdit(true);
    setEditMessage(null);
    try {
      const res = await fetch(`/api/admin/klippekort-batches/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editForm.name.trim(),
          active: editForm.active,
          startDate: editForm.startDate,
          endDate: editForm.endDate,
          packages,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setEditMessage({ ok: false, text: data.error ?? "Kunne ikke lagre." });
        return;
      }
      setEditingId(null);
      await loadBatches();
    } catch {
      setEditMessage({ ok: false, text: "Kunne ikke lagre akkurat nå." });
    } finally {
      setSavingEdit(false);
    }
  }

  /**
   * Hurtig av/på-bryter direkte på raden – samme PATCH-endepunkt som
   * "Rediger"-skjemaet bruker (se app/api/admin/klippekort-batches/[id]/route.ts),
   * bare med ETT felt ({ active }) i stedet for alle feltene. Spart admin
   * fra å måtte åpne hele redigeringsskjemaet bare for å slå en periode av/på.
   */
  async function handleToggleActive(b: KlippekortBatch) {
    setTogglingId(b.id);
    try {
      const res = await fetch(`/api/admin/klippekort-batches/${b.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !b.active }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        window.alert(data.error ?? "Kunne ikke endre status.");
        return;
      }
      await loadBatches();
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDelete(b: KlippekortBatch) {
    if (
      !window.confirm(
        `Slette perioden "${b.name}"? Dette kan ikke angres. Klippekort som allerede er solgt fra denne perioden, beholdes uendret.`
      )
    )
      return;

    setDeletingId(b.id);
    try {
      const res = await fetch(`/api/admin/klippekort-batches/${b.id}`, { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) window.alert(data.error ?? "Kunne ikke slette perioden.");
      await loadBatches();
    } finally {
      setDeletingId(null);
    }
  }

  function renderPackageRows(
    form: BatchFormState,
    setForm: (fn: (f: BatchFormState) => BatchFormState) => void,
    idPrefix: string
  ) {
    return (
      <div className={styles.formRow}>
        <label>Pakker (antall kamper + pris)</label>
        {form.packages.map((row, index) => (
          <div key={`${idPrefix}-${index}`} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
            <input
              type="number"
              min={1}
              step={1}
              style={{ width: 90 }}
              value={row.quantity}
              onChange={(e) => updatePackageRow(setForm, index, { quantity: e.target.value })}
              placeholder="Antall"
              aria-label="Antall kamper"
            />
            <span>kamper for kr</span>
            <input
              type="number"
              min={0}
              step="0.01"
              style={{ width: 110 }}
              value={row.priceKr}
              onChange={(e) => updatePackageRow(setForm, index, { priceKr: e.target.value })}
              placeholder="Pris"
              aria-label="Pris i kroner"
            />
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => removePackageRow(setForm, index)}
              disabled={form.packages.length <= 1}
            >
              Fjern
            </button>
          </div>
        ))}
        <button type="button" className={styles.secondaryButton} onClick={() => addPackageRow(setForm)}>
          + Legg til pakke
        </button>
      </div>
    );
  }

  return (
    <>
      <AdminNav active="koder" />
      <main className={styles.page}>
        <div className={styles.tabPanel}>
          <KoderTabs active="klippekort" />
          <h1 className={styles.title}>Klippekort</h1>
          <p className={styles.subtitle}>
            Hver periode har sin egen gyldighetsdato og egne pakker (antall kamper + pris) – kunden ser kun periodene
            som er markert aktive når de kjøper klippekort.
          </p>

          <div className={styles.card}>
            <div
              style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}
            >
              <h2 style={{ marginTop: 0, fontSize: "1.1rem" }}>Alle perioder</h2>
              {!creating && (
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => {
                    setCreating(true);
                    setCreateForm(EMPTY_FORM);
                    setCreateMessage(null);
                  }}
                >
                  + Ny periode
                </button>
              )}
            </div>

            {creating && (
              <form onSubmit={handleCreate} className={styles.form} style={{ marginTop: 12, marginBottom: 16 }}>
                <div className={styles.formRow}>
                  <label htmlFor="new-batch-name">Navn</label>
                  <input
                    id="new-batch-name"
                    type="text"
                    maxLength={100}
                    value={createForm.name}
                    onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="F.eks. Klippekort 2027 (1. halvår)"
                  />
                </div>
                <div className={styles.formRow}>
                  <label htmlFor="new-batch-start">Gyldig fra</label>
                  <input
                    id="new-batch-start"
                    type="date"
                    value={createForm.startDate}
                    onChange={(e) => setCreateForm((f) => ({ ...f, startDate: e.target.value }))}
                  />
                </div>
                <div className={styles.formRow}>
                  <label htmlFor="new-batch-end">Gyldig til</label>
                  <input
                    id="new-batch-end"
                    type="date"
                    value={createForm.endDate}
                    onChange={(e) => setCreateForm((f) => ({ ...f, endDate: e.target.value }))}
                  />
                </div>
                {renderPackageRows(createForm, setCreateForm, "new")}
                <label className={styles.checkboxOption}>
                  <input
                    type="checkbox"
                    checked={createForm.active}
                    onChange={(e) => setCreateForm((f) => ({ ...f, active: e.target.checked }))}
                  />
                  Aktiv (kunder kan kjøpe fra denne perioden nå)
                </label>

                {createMessage && (
                  <p className={createMessage.ok ? styles.success : styles.error}>{createMessage.text}</p>
                )}

                <div style={{ display: "flex", gap: 8 }}>
                  <button type="submit" className={styles.submitButton} disabled={savingCreate}>
                    {savingCreate ? "Lagrer …" : "Opprett"}
                  </button>
                  <button type="button" className={styles.secondaryButton} onClick={() => setCreating(false)}>
                    Avbryt
                  </button>
                </div>
              </form>
            )}

            {loading ? (
              <p>Laster …</p>
            ) : batches.length === 0 ? (
              <p className={styles.bookingMeta}>Ingen klippekort-perioder opprettet ennå.</p>
            ) : (
              <div className={styles.userList}>
                {batches.map((b) => (
                  <div key={b.id}>
                    {editingId === b.id ? (
                      <form
                        onSubmit={handleSaveEdit}
                        className={styles.form}
                        style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 12 }}
                      >
                        <div className={styles.formRow}>
                          <label htmlFor="edit-batch-name">Navn</label>
                          <input
                            id="edit-batch-name"
                            type="text"
                            maxLength={100}
                            value={editForm.name}
                            onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                          />
                        </div>
                        <div className={styles.formRow}>
                          <label htmlFor="edit-batch-start">Gyldig fra</label>
                          <input
                            id="edit-batch-start"
                            type="date"
                            value={editForm.startDate}
                            onChange={(e) => setEditForm((f) => ({ ...f, startDate: e.target.value }))}
                          />
                        </div>
                        <div className={styles.formRow}>
                          <label htmlFor="edit-batch-end">Gyldig til</label>
                          <input
                            id="edit-batch-end"
                            type="date"
                            value={editForm.endDate}
                            onChange={(e) => setEditForm((f) => ({ ...f, endDate: e.target.value }))}
                          />
                        </div>
                        {renderPackageRows(editForm, setEditForm, "edit")}
                        <label className={styles.checkboxOption}>
                          <input
                            type="checkbox"
                            checked={editForm.active}
                            onChange={(e) => setEditForm((f) => ({ ...f, active: e.target.checked }))}
                          />
                          Aktiv (kunder kan kjøpe fra denne perioden nå)
                        </label>

                        {editMessage && (
                          <p className={editMessage.ok ? styles.success : styles.error}>{editMessage.text}</p>
                        )}

                        <div style={{ display: "flex", gap: 8 }}>
                          <button type="submit" className={styles.submitButton} disabled={savingEdit}>
                            {savingEdit ? "Lagrer …" : "Lagre"}
                          </button>
                          <button type="button" className={styles.secondaryButton} onClick={cancelEdit}>
                            Avbryt
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className={styles.userRow}>
                        <div>
                          <strong>{b.name}</strong>
                          <div className={styles.bookingMeta}>
                            {b.active ? "Aktiv" : "Ikke aktiv"} · Gyldig {b.startDate} – {b.endDate}
                            {" · "}
                            {b.packages.map((p) => `${p.quantity} kamper: kr ${formatKr(p.priceOre)}`).join(", ")}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className={styles.secondaryButton}
                            disabled={togglingId === b.id}
                            onClick={() => handleToggleActive(b)}
                          >
                            {togglingId === b.id ? "Endrer …" : b.active ? "Deaktiver" : "Aktiver"}
                          </button>
                          <button type="button" className={styles.secondaryButton} onClick={() => startEdit(b)}>
                            Rediger
                          </button>
                          <button
                            type="button"
                            className={styles.dangerButton}
                            disabled={deletingId === b.id}
                            onClick={() => handleDelete(b)}
                          >
                            {deletingId === b.id ? "Sletter …" : "Slett"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
