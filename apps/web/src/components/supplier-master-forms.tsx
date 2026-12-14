"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "@/components/locale-provider";

interface SupplierOption {
  id: string;
  name: string;
}

async function postJson(
  path: string,
  body: Record<string, unknown>,
  locale: string,
): Promise<Record<string, unknown>> {
  const response = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
      "x-locale": locale,
    },
    body: JSON.stringify(body),
  });
  const json = (await response.json()) as { error?: { message?: string } };
  if (!response.ok) throw new Error(json.error?.message ?? "request failed");
  return json as Record<string, unknown>;
}

export function SupplierMasterForms({ suppliers }: { suppliers: SupplierOption[] }) {
  const { locale, t } = useLocale();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [iban, setIban] = useState("");
  const [bic, setBic] = useState("");

  const [contactSupplierId, setContactSupplierId] = useState(suppliers[0]?.id ?? "");
  const [contactName, setContactName] = useState("");
  const [channel, setChannel] = useState("phone");
  const [contactValue, setContactValue] = useState("");

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await work();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("common.unexpectedError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>{t("supplierMaster.title")}</h2>
      <p className="small muted">{t("supplierMaster.hint")}</p>
      {error && (
        <div className="error-box" role="alert">
          {error}
        </div>
      )}
      {message && (
        <div className="success-box" role="status">
          {message}
        </div>
      )}

      <h3 className="small muted">{t("supplierMaster.create")}</h3>
      <div className="form-row">
        <input
          value={name}
          placeholder={t("supplierMaster.name")}
          onChange={(event) => setName(event.target.value)}
        />
        <input
          value={email}
          placeholder={t("supplierMaster.email")}
          onChange={(event) => setEmail(event.target.value)}
        />
        <input
          value={phone}
          placeholder={t("supplierMaster.phone")}
          onChange={(event) => setPhone(event.target.value)}
        />
        <input
          value={iban}
          placeholder={t("supplierMaster.iban")}
          onChange={(event) => setIban(event.target.value)}
        />
        <input
          value={bic}
          placeholder={t("supplierMaster.bic")}
          onChange={(event) => setBic(event.target.value)}
        />
      </div>
      <button
        type="button"
        disabled={busy || !name.trim()}
        onClick={() =>
          run(async () => {
            await postJson(
              "/api/v1/suppliers",
              {
                name,
                contactEmail: email || null,
                contactPhone: phone || null,
                bankAccountIban: iban || null,
                bankAccountBic: bic || null,
              },
              locale,
            );
            setName("");
            setEmail("");
            setPhone("");
            setIban("");
            setBic("");
            setMessage(t("supplierMaster.created"));
          })
        }
      >
        {t("supplierMaster.create")}
      </button>

      <h3 className="small muted" style={{ marginTop: 24 }}>
        {t("supplierMaster.contactTitle")}
      </h3>
      {suppliers.length === 0 ? (
        <p className="muted">{t("supplierMaster.noSuppliers")}</p>
      ) : (
        <>
          <div className="form-row">
            <select
              value={contactSupplierId}
              onChange={(event) => setContactSupplierId(event.target.value)}
            >
              {suppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </select>
            <input
              value={contactName}
              placeholder={t("supplierMaster.contactName")}
              onChange={(event) => setContactName(event.target.value)}
            />
            <select value={channel} onChange={(event) => setChannel(event.target.value)}>
              <option value="phone">phone</option>
              <option value="secure_portal">secure_portal</option>
              <option value="other_approved">other_approved</option>
            </select>
            <input
              value={contactValue}
              placeholder={t("supplierMaster.contactValue")}
              onChange={(event) => setContactValue(event.target.value)}
            />
          </div>
          <button
            type="button"
            className="secondary"
            disabled={busy || !contactSupplierId || !contactName.trim() || !contactValue.trim()}
            onClick={() =>
              run(async () => {
                await postJson(
                  `/api/v1/suppliers/${contactSupplierId}/trusted-contacts`,
                  { name: contactName, channel, value: contactValue },
                  locale,
                );
                setContactName("");
                setContactValue("");
                setMessage(t("supplierMaster.contactAdded"));
              })
            }
          >
            {t("supplierMaster.addContact")}
          </button>
        </>
      )}
    </section>
  );
}
