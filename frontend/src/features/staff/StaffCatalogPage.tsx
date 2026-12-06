import { Plus } from "lucide-react";
import { useState } from "react";
import { useAppSelector } from "../../app/hooks";
import { selectCurrentUser } from "../auth/authSlice";
import { hasPermission } from "../auth/authUtils";
import type { CatalogEditorTarget } from "./catalogFormUtils";
import { CategoriesCatalogTab } from "./CategoriesCatalogTab";
import { ProvidersCatalogTab } from "./ProvidersCatalogTab";
import { ServicesCatalogTab } from "./ServicesCatalogTab";

type CatalogTab = "services" | "categories" | "providers";

const CREATE_CTA_LABELS: Readonly<Record<CatalogTab, string>> = {
  services: "New service",
  categories: "New category",
  providers: "New provider",
};

/** Live Staff/Admin catalog console scoped by caller permissions. */
export function StaffCatalogPage() {
  const currentUser = useAppSelector(selectCurrentUser);
  const permissions = currentUser?.permissions;

  const canManageServices = hasPermission(permissions, "service:manage");
  const canManageProviders = hasPermission(permissions, "provider:manage");
  const canManageSchedules = hasPermission(permissions, "schedule:manage");

  const permittedTabs: Array<{ key: CatalogTab; label: string }> = [];
  if (canManageServices) {
    permittedTabs.push(
      { key: "services", label: "Services" },
      { key: "categories", label: "Categories" },
    );
  }
  if (canManageProviders) {
    permittedTabs.push({ key: "providers", label: "Providers" });
  }

  const [selectedTab, setSelectedTab] = useState<CatalogTab>("services");
  const [editorTarget, setEditorTarget] = useState<CatalogEditorTarget>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const activeTab = permittedTabs.some((tab) => tab.key === selectedTab)
    ? selectedTab
    : (permittedTabs[0]?.key ?? null);

  const switchTab = (nextTab: CatalogTab) => {
    setSelectedTab(nextTab);
    setEditorTarget(null);
    setActionNotice(null);
  };

  return (
    <div className="space-y-6 text-left">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-[26px] leading-[1.2] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
            Catalog
          </h1>
          <p className="max-w-[60ch] text-[15px] text-[var(--ink-muted)]">
            Add and update services, categories, and providers.
          </p>
        </div>

        {activeTab && (
          <button
            type="button"
            onClick={() => {
              setActionNotice(null);
              setEditorTarget({ mode: "create" });
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[4px] bg-[var(--accent)] px-3.5 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>{CREATE_CTA_LABELS[activeTab]}</span>
          </button>
        )}
      </div>

      {actionNotice && (
        <div
          role="status"
          className="rounded-[6px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3 text-[14px] font-medium text-[var(--accent)]"
        >
          {actionNotice}
        </div>
      )}

      {permittedTabs.length > 0 && (
        <div
          role="tablist"
          aria-label="Catalog sections"
          className="flex flex-wrap gap-2 border-b border-[var(--border-rule)] pb-3"
        >
          {permittedTabs.map((tab) => {
            const isSelected = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => switchTab(tab.key)}
                className={`min-h-[38px] rounded-[4px] border px-3.5 text-[14px] font-medium transition-colors ${
                  isSelected
                    ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "border-[var(--border-rule)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {activeTab === "services" && (
        <ServicesCatalogTab
          canManageProviders={canManageProviders}
          canManageSchedules={canManageSchedules}
          editorTarget={editorTarget}
          onOpenEdit={(id) => {
            setActionNotice(null);
            setEditorTarget({ mode: "edit", id });
          }}
          onCloseEditor={() => setEditorTarget(null)}
          onNotify={setActionNotice}
        />
      )}

      {activeTab === "categories" && (
        <CategoriesCatalogTab
          editorTarget={editorTarget}
          onOpenEdit={(id) => {
            setActionNotice(null);
            setEditorTarget({ mode: "edit", id });
          }}
          onCloseEditor={() => setEditorTarget(null)}
          onNotify={setActionNotice}
        />
      )}

      {activeTab === "providers" && (
        <ProvidersCatalogTab
          editorTarget={editorTarget}
          onOpenEdit={(id) => {
            setActionNotice(null);
            setEditorTarget({ mode: "edit", id });
          }}
          onCloseEditor={() => setEditorTarget(null)}
          onNotify={setActionNotice}
        />
      )}
    </div>
  );
}
