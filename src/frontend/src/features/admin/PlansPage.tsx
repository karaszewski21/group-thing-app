import { Box, Heading, Input, Text } from "@chakra-ui/react";
import { useState } from "react";
import type { AdminPlan, AdminPlansUpdateRequest, PlanCode } from "../../api/plans";
import { PrimaryButton } from "../../components/shared/PrimaryButton";
import { useAdminPlans } from "../../hooks/useAdminPlans";
import { PLAN_LIMIT_MAX, parsePlanLimit } from "./plansForm";

type LimitField = "max_active_groups" | "max_featured_items" | "max_user_scenes";

const ROWS: { field: LimitField; label: string; max: number }[] = [
  { field: "max_active_groups", label: "Aktywne grupy", max: PLAN_LIMIT_MAX.groups },
  { field: "max_featured_items", label: "Wyróżnione rzeczy", max: PLAN_LIMIT_MAX.featured },
  { field: "max_user_scenes", label: "Własne sceny", max: PLAN_LIMIT_MAX.scenes },
];

const HINT_ID = "plans-save-hint";

const cellStyle = { padding: "10px 8px", borderTop: "1px solid #E2E8F0", textAlign: "left", verticalAlign: "top" } as const;
const headStyle = {
  padding: "8px",
  textAlign: "left",
  fontSize: "12px",
  fontWeight: 600,
  color: "#64748B",
  textTransform: "uppercase",
  letterSpacing: ".04em",
} as const;

/** `/admin/plans`: the per-plan limits. Gated on `ADMIN` by the backend. */
export function PlansPage() {
  const { data, loading, error, update } = useAdminPlans();
  const [saved, setSaved] = useState(false);

  async function handleSave(request: AdminPlansUpdateRequest) {
    await update(request);
    setSaved(true);
  }

  return (
    <Box maxW="800px">
      <Heading as="h1" fontSize="24px" fontWeight="700" color="#0F172A" mb="4px">
        Plany kont
      </Heading>
      <Text fontSize="14px" color="#64748B" mb="20px">
        Limity dla każdego planu. 0 = funkcja wyłączona w tym planie. Zmiana działa od razu — istniejące grupy, sceny i
        wyróżnienia zostają.
      </Text>
      {error ? (
        <Text color="red.500">Błąd: {error}</Text>
      ) : loading ? (
        <Text>Ładowanie…</Text>
      ) : (
        <PlansEditor plans={data} saved={saved} onEdit={() => setSaved(false)} onSave={handleSave} />
      )}
      <Text fontSize="13px" color="#64748B" mt="16px">
        Plan wynika z konta: osoba = Użytkownik, właściciel organizacji = Organizacja Basic. Oba plany są darmowe.
      </Text>
    </Box>
  );
}

type PlansDraft = Record<string, Record<LimitField, string>>;

function seedDraft(plans: AdminPlan[]): PlansDraft {
  return Object.fromEntries(
    plans.map((plan) => [
      plan.plan,
      {
        max_active_groups: String(plan.max_active_groups),
        max_featured_items: String(plan.max_featured_items),
        max_user_scenes: String(plan.max_user_scenes),
      },
    ]),
  );
}

function tokensOf(plans: AdminPlan[]): string {
  return plans.map((plan) => `${plan.plan}@${plan.updated_at}`).join("|");
}

function fieldId(plan: PlanCode, field: LimitField): string {
  return `plan-${plan}-${field}`;
}

function PlansEditor({
  plans,
  saved,
  onEdit,
  onSave,
}: {
  plans: AdminPlan[];
  saved: boolean;
  onEdit: () => void;
  onSave: (request: AdminPlansUpdateRequest) => Promise<void>;
}) {
  const [draft, setDraft] = useState(() => seedDraft(plans));
  const [dirty, setDirty] = useState(false);
  // The rows (with their tokens) the draft was based on; a save with them turns a foreign change into the server's 409.
  const [seeded, setSeeded] = useState(plans);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // A new stored version re-seeds the form only while nothing is being edited.
  if (!dirty && tokensOf(plans) !== tokensOf(seeded)) {
    setSeeded(plans);
    setDraft(seedDraft(plans));
  }

  const parsed = seeded.map((plan) => ({
    plan,
    fields: ROWS.map((row) => ({ ...row, ...parsePlanLimit(draft[plan.plan][row.field], row.max) })),
  }));
  const invalid = parsed.some(({ fields }) => fields.some((field) => field.error !== null));

  function edit(plan: PlanCode, field: LimitField, raw: string) {
    setDraft((prev) => ({ ...prev, [plan]: { ...prev[plan], [field]: raw } }));
    setDirty(true);
    setSaveError(null);
    onEdit();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (invalid || saving) return;
    const request: AdminPlansUpdateRequest = {
      plans: parsed.map(({ plan, fields }) => {
        const value = (name: LimitField) => fields.find((field) => field.field === name)?.value ?? 0;
        return {
          plan: plan.plan,
          max_active_groups: value("max_active_groups"),
          max_featured_items: value("max_featured_items"),
          max_user_scenes: value("max_user_scenes"),
          updated_at: plan.updated_at,
        };
      }),
    };
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(request);
      setDirty(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Box
      as="form"
      onSubmit={handleSubmit}
      bg="white"
      border="1px solid"
      borderColor="#E2E8F0"
      borderRadius="12px"
      p={{ base: "18px", md: "32px" }}
    >
      <Box overflowX="auto">
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th scope="col" style={headStyle}>
                Limit
              </th>
              {seeded.map((plan) => (
                <th key={plan.plan} scope="col" style={headStyle}>
                  {plan.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row, rowIndex) => (
              <tr key={row.field}>
                <th scope="row" style={{ ...cellStyle, fontSize: "14px", fontWeight: 600, color: "#334155" }}>
                  {row.label}
                  <Text as="span" display="block" fontSize="12.5px" fontWeight="400" color="#64748B">
                    0–{row.max}
                  </Text>
                </th>
                {parsed.map(({ plan, fields }) => {
                  const { error } = fields[rowIndex];
                  const id = fieldId(plan.plan, row.field);
                  const errorId = `${id}-error`;
                  return (
                    <td key={plan.plan} style={cellStyle}>
                      <Input
                        id={id}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxW="110px"
                        aria-label={`${row.label} — ${plan.name}`}
                        value={draft[plan.plan][row.field]}
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? errorId : undefined}
                        onChange={(e) => edit(plan.plan, row.field, e.target.value)}
                      />
                      {error && (
                        <Text id={errorId} role="alert" fontSize="13px" fontWeight="600" color="#B23B3B" mt="6px">
                          {error}
                        </Text>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </Box>
      {saveError && (
        <Box role="alert" mt="16px" p="12px" bg="#FEE2E2" borderRadius="8px" fontSize="13px" color="#991B1B">
          {saveError}
        </Box>
      )}
      <Box display="flex" flexWrap="wrap" gap="8px" alignItems="center" mt="16px">
        <PrimaryButton
          type="submit"
          loading={saving}
          aria-disabled={invalid ? true : undefined}
          aria-describedby={invalid ? HINT_ID : undefined}
        >
          Zapisz
        </PrimaryButton>
        {invalid && (
          <Text id={HINT_ID} fontSize="13px" color="#64748B">
            Popraw błędy, aby zapisać.
          </Text>
        )}
      </Box>
      <Text role="status" mt="12px" fontSize="13px" fontWeight="600" color="#117B63">
        {saved && !saveError ? "Zapisano plany." : ""}
      </Text>
    </Box>
  );
}
