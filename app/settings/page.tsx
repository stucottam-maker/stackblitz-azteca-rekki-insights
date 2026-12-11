"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";

import PwaInstallButton, { useInstallCardVisible } from "../components/PwaInstallButton";
import { LanguageSettings, useAppLanguage } from "../components/AppLanguage";
import { useWorkspace } from "../components/WorkspaceProvider";
import {
  ORGANISATION_SETTINGS_KEY,
  defaultOrganisationSettings,
  type OrganisationSettings,
} from "../lib/purchasing";
import { supabase } from "../lib/supabase";
import { persistWorkspaceState, readWorkspaceState } from "../lib/workspaceState";

type TeamSite = {
  id: string;
  name: string;
  location?: string | null;
};

type TeamMember = {
  userId: string;
  email: string;
  fullName: string;
  role: "owner" | "admin" | "member";
  joinedAt?: string;
  siteId: string;
  siteRole: "manager" | "chef" | "member" | "viewer";
};

type TeamPayload = {
  members: Array<{
    userId: string;
    email: string;
    fullName: string;
    role: TeamMember["role"];
    joinedAt?: string;
    sites?: Array<{ siteId: string; role: TeamMember["siteRole"] }>;
  }>;
  sites: TeamSite[];
  canManageOwners: boolean;
  error?: string;
};

async function authHeaders(json = false) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error("Your session has expired. Sign in again.");
  return {
    Authorization: `Bearer ${session.access_token}`,
    ...(json ? { "Content-Type": "application/json" } : {}),
  };
}

export default function SettingsPage() {
  const { activeWorkspace } = useWorkspace();
  const { language, t } = useAppLanguage();
  const showInstallCard = useInstallCardVisible();
  const [demoAllowed, setDemoAllowed] = useState(false);
  const [settings, setSettings] = useState<OrganisationSettings>(defaultOrganisationSettings);
  const [saved, setSaved] = useState(false);

  const [teamLoading, setTeamLoading] = useState(true);
  const [teamAllowed, setTeamAllowed] = useState(true);
  const [teamError, setTeamError] = useState("");
  const [teamMessage, setTeamMessage] = useState("");
  const [teamSites, setTeamSites] = useState<TeamSite[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [canManageOwners, setCanManageOwners] = useState(false);
  const [teamBusy, setTeamBusy] = useState("");
  const [invite, setInvite] = useState({
    fullName: "",
    email: "",
    organisationRole: "member" as TeamMember["role"],
    siteId: "",
    siteRole: "chef" as TeamMember["siteRole"],
  });

  useEffect(() => {
    readWorkspaceState<OrganisationSettings>(
      ORGANISATION_SETTINGS_KEY,
      defaultOrganisationSettings
    )
      .then((stored) =>
        setSettings({
          ...defaultOrganisationSettings,
          ...stored,
          name:
            stored.name && stored.name !== defaultOrganisationSettings.name
              ? stored.name
              : activeWorkspace?.organisationName || stored.name || defaultOrganisationSettings.name,
          internalOrderEmails:
            stored.internalOrderEmails ?? defaultOrganisationSettings.internalOrderEmails,
        })
      )
      .catch((error) => console.error("Settings cloud load failed", error));
  }, [activeWorkspace?.organisationName]);

  async function loadTeam() {
    setTeamLoading(true);
    setTeamError("");
    try {
      const response = await fetch("/api/team", { headers: await authHeaders() });
      const payload = (await response.json()) as TeamPayload;
      if (response.status === 403) {
        setTeamAllowed(false);
        setTeamMembers([]);
        setTeamSites([]);
        return;
      }
      if (!response.ok) throw new Error(payload.error || "Could not load the team.");

      setTeamAllowed(true);
      setCanManageOwners(Boolean(payload.canManageOwners));
      setTeamSites(payload.sites ?? []);
      setTeamMembers(
        (payload.members ?? []).map((member) => ({
          userId: member.userId,
          email: member.email,
          fullName: member.fullName,
          role: member.role,
          joinedAt: member.joinedAt,
          siteId: member.sites?.[0]?.siteId ?? payload.sites?.[0]?.id ?? "",
          siteRole: member.sites?.[0]?.role ?? "member",
        }))
      );
      setInvite((current) => ({
        ...current,
        siteId: current.siteId || payload.sites?.[0]?.id || "",
      }));
    } catch (error: any) {
      setTeamError(error?.message || "Could not load the team.");
    } finally {
      setTeamLoading(false);
    }
  }

  useEffect(() => {
    void loadTeam();
  }, [activeWorkspace?.organisationId, activeWorkspace?.siteId]);

  useEffect(() => {
    let active = true;
    setDemoAllowed(false);
    if (canManageOwners && teamAllowed && !teamLoading) {
      void (async () => {
        try {
          const response = await fetch("/api/admin/demo-login", {
            headers: await authHeaders(),
            cache: "no-store",
          });
          if (active) setDemoAllowed(response.ok);
        } catch {
          // Fail closed: this is a platform-owner-only tool.
        }
      })();
    }
    return () => { active = false; };
  }, [canManageOwners, teamAllowed, teamLoading, activeWorkspace?.organisationId, activeWorkspace?.siteId]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    await persistWorkspaceState(ORGANISATION_SETTINGS_KEY, JSON.stringify(settings));
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2500);
  }

  function updateEmail(index: number, value: string) {
    setSettings((current) => ({
      ...current,
      internalOrderEmails: current.internalOrderEmails.map((email, emailIndex) =>
        emailIndex === index ? value : email
      ),
    }));
  }

  async function inviteMember(event: FormEvent) {
    event.preventDefault();
    if (!invite.email.trim()) return;
    setTeamBusy("invite");
    setTeamError("");
    setTeamMessage("");
    try {
      const response = await fetch("/api/team", {
        method: "POST",
        headers: await authHeaders(true),
        body: JSON.stringify({
          email: invite.email,
          fullName: invite.fullName,
          organisationRole: invite.organisationRole,
          siteId: invite.siteId,
          siteRole: invite.siteRole,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not add this team member.");
      setInvite((current) => ({
        ...current,
        fullName: "",
        email: "",
        organisationRole: "member",
        siteRole: "chef",
      }));
      setTeamMessage(payload.existingAccount ? "Team access added." : "Invitation sent.");
      await loadTeam();
    } catch (error: any) {
      setTeamError(error?.message || "Could not add this team member.");
    } finally {
      setTeamBusy("");
    }
  }

  function patchMember(userId: string, patch: Partial<TeamMember>) {
    setTeamMembers((current) =>
      current.map((member) => (member.userId === userId ? { ...member, ...patch } : member))
    );
  }

  async function saveMember(member: TeamMember) {
    setTeamBusy(member.userId);
    setTeamError("");
    setTeamMessage("");
    try {
      const response = await fetch("/api/team", {
        method: "PATCH",
        headers: await authHeaders(true),
        body: JSON.stringify({
          userId: member.userId,
          organisationRole: member.role,
          siteId: member.siteId,
          siteRole: member.siteRole,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not update access.");
      setTeamMessage(`Access updated for ${member.fullName || member.email}.`);
      await loadTeam();
    } catch (error: any) {
      setTeamError(error?.message || "Could not update access.");
    } finally {
      setTeamBusy("");
    }
  }

  async function removeMember(member: TeamMember) {
    if (!window.confirm(`Remove ${member.fullName || member.email} from this restaurant?`)) return;
    setTeamBusy(member.userId);
    setTeamError("");
    setTeamMessage("");
    try {
      const response = await fetch("/api/team", {
        method: "DELETE",
        headers: await authHeaders(true),
        body: JSON.stringify({ userId: member.userId }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not remove access.");
      setTeamMessage("Team member removed.");
      await loadTeam();
    } catch (error: any) {
      setTeamError(error?.message || "Could not remove access.");
    } finally {
      setTeamBusy("");
    }
  }

  return (
    <div className="page settings-page" data-kommee-language-ui="" lang={language}>
      <header className="topbar" data-kommee-language-ui="" lang={language}>
        <div>
          <p className="eyebrow">{t("Workspace")}</p>
          <h1>{t("Settings")}</h1>
          <p className="page-description">
            {activeWorkspace
              ? `${activeWorkspace.organisationName} · ${activeWorkspace.siteName}`
              : t("Manage this restaurant workspace.")}
          </p>
        </div>
      </header>

      <LanguageSettings />

      {showInstallCard && <section className="panel pwa-settings-card">
        <div>
          <p className="panel-kicker">{t("Mobile app")}</p>
          <h2>{t("Install Kommee")}</h2>
          <p className="page-description">
            {t("Add Kommee to the home screen so it opens like a kitchen app.")}
          </p>
        </div>
        <PwaInstallButton className="primary-button pwa-settings-install" />
      </section>}

      {demoAllowed && canManageOwners && teamAllowed && !teamLoading && (
        <section className="panel" style={{ marginBottom: 16 }}>
          <div className="panel-header">
            <div>
              <p className="panel-kicker">{t("Developer tools")}</p>
              <h2>{t("Demonstration login")}</h2>
              <p className="muted-text">{t("Set up a separate, sample-only Kommee account for Google Play reviewers.")}</p>
            </div>
            <Link href="/settings/demo-login" className="secondary-inline-button">
              {t("Set up demo")}
            </Link>
          </div>
        </section>
      )}

      <form className="panel organisation-settings" onSubmit={submit}>
        <div className="panel-header">
          <div>
            <p className="panel-kicker">{t("Purchasing")}</p>
            <h2>{t("Order delivery")}</h2>
          </div>
          <button className="primary-button" type="submit">{t("Save settings")}</button>
        </div>

        {saved && <div className="settings-saved">{t("Settings saved.")}</div>}

        <label className="settings-field">
          <span>{t("Organisation name")}</span>
          <input
            value={settings.name}
            onChange={(event) =>
              setSettings((current) => ({ ...current, name: event.target.value }))
            }
          />
        </label>

        <div className="settings-section">
          <div>
            <strong>{t("Internal order emails")}</strong>
            <p>{t("Copies are sent to these contacts when an order is placed.")}</p>
          </div>
          {settings.internalOrderEmails.map((email, index) => (
            <div className="settings-email-row" key={index}>
              <input
                type="email"
                aria-label={`${t("Internal order email")} ${index + 1}`}
                value={email}
                onChange={(event) => updateEmail(index, event.target.value)}
              />
              <button
                className="cancel-button"
                type="button"
                onClick={() =>
                  setSettings((current) => ({
                    ...current,
                    internalOrderEmails: current.internalOrderEmails.filter(
                      (_, emailIndex) => emailIndex !== index
                    ),
                  }))
                }
              >
                {t("Remove")}
              </button>
            </div>
          ))}
          <button
            className="secondary-inline-button"
            type="button"
            onClick={() =>
              setSettings((current) => ({
                ...current,
                internalOrderEmails: [...current.internalOrderEmails, ""],
              }))
            }
          >
            {t("Add contact email")}
          </button>
        </div>

        <div className="settings-options">
          {([
            ["sendInternalCopy", "Send order confirmation internally"],
            ["sendSupplierEmail", "Send order directly to supplier"],
            ["attachPurchaseOrder", "Include purchase order PDF"],
            ["includeOrderNotes", "Include delivery notes"],
          ] as const).map(([key, label]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={settings[key]}
                onChange={(event) =>
                  setSettings((current) => ({ ...current, [key]: event.target.checked }))
                }
              />
              <span>{t(label)}</span>
            </label>
          ))}
        </div>
      </form>

      <section className="panel team-management-card">
        <div className="panel-header">
          <div>
            <p className="panel-kicker">{t("People & access")}</p>
            <h2>{t("Team")}</h2>
            <p className="page-description">
              {t("Invite staff, choose their role and control site access without sharing logins.")}
            </p>
          </div>
          {teamAllowed && !teamLoading && (
            <button type="button" className="secondary-inline-button" onClick={() => void loadTeam()}>
              {t("Refresh")}
            </button>
          )}
        </div>

        {teamLoading ? (
          <div className="team-loading">{t("Loading team…")}</div>
        ) : !teamAllowed ? (
          <div className="team-permission-note">
            {t("Team management is available to restaurant owners and admins.")}
          </div>
        ) : (
          <>
            {teamError && <div className="team-error">{t(teamError)}</div>}
            {teamMessage && <div className="settings-saved">{t(teamMessage)}</div>}

            <div className="team-list">
              {teamMembers.map((member) => (
                <article className="team-row" key={member.userId}>
                  <div>
                    <strong>{member.fullName || member.email || t("Team member")}</strong>
                    <span>{member.email || member.userId}</span>
                  </div>

                  <select
                    aria-label={`${t("Organisation role")}: ${member.fullName || member.email}`}
                    value={member.role}
                    onChange={(event) =>
                      patchMember(member.userId, { role: event.target.value as TeamMember["role"] })
                    }
                  >
                    {canManageOwners && <option value="owner">{t("Owner")}</option>}
                    <option value="admin">{t("Admin")}</option>
                    <option value="member">{t("Member")}</option>
                  </select>

                  <select
                    aria-label={`${t("Site")}: ${member.fullName || member.email}`}
                    value={member.siteId}
                    onChange={(event) => patchMember(member.userId, { siteId: event.target.value })}
                  >
                    {teamSites.map((site) => (
                      <option key={site.id} value={site.id}>{site.name}</option>
                    ))}
                  </select>

                  <select
                    aria-label={`${t("Site role")}: ${member.fullName || member.email}`}
                    value={member.siteRole}
                    onChange={(event) =>
                      patchMember(member.userId, { siteRole: event.target.value as TeamMember["siteRole"] })
                    }
                  >
                    <option value="manager">{t("Manager")}</option>
                    <option value="chef">{t("Chef")}</option>
                    <option value="member">{t("Member")}</option>
                    <option value="viewer">{t("Viewer")}</option>
                  </select>

                  <div className="team-row-actions">
                    <button
                      type="button"
                      className="secondary-inline-button"
                      disabled={teamBusy === member.userId}
                      onClick={() => void saveMember(member)}
                    >
                      {t("Save")}
                    </button>
                    <button
                      type="button"
                      className="cancel-button"
                      disabled={teamBusy === member.userId}
                      onClick={() => void removeMember(member)}
                    >
                      {t("Remove")}
                    </button>
                  </div>
                </article>
              ))}
            </div>

            <form className="team-form-grid" onSubmit={inviteMember}>
              <label>
                <span>{t("Name")}</span>
                <input
                  value={invite.fullName}
                  placeholder={t("Chef name")}
                  onChange={(event) => setInvite((current) => ({ ...current, fullName: event.target.value }))}
                />
              </label>
              <label>
                <span>{t("Email")}</span>
                <input
                  type="email"
                  required
                  value={invite.email}
                  placeholder="chef@example.com"
                  onChange={(event) => setInvite((current) => ({ ...current, email: event.target.value }))}
                />
              </label>
              <label>
                <span>{t("Organisation role")}</span>
                <select
                  value={invite.organisationRole}
                  onChange={(event) =>
                    setInvite((current) => ({ ...current, organisationRole: event.target.value as TeamMember["role"] }))
                  }
                >
                  {canManageOwners && <option value="owner">{t("Owner")}</option>}
                  <option value="admin">{t("Admin")}</option>
                  <option value="member">{t("Member")}</option>
                </select>
              </label>
              <label>
                <span>{t("Site")}</span>
                <select
                  value={invite.siteId}
                  onChange={(event) => setInvite((current) => ({ ...current, siteId: event.target.value }))}
                >
                  {teamSites.map((site) => (
                    <option key={site.id} value={site.id}>{site.name}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>{t("Kitchen role")}</span>
                <select
                  value={invite.siteRole}
                  onChange={(event) =>
                    setInvite((current) => ({ ...current, siteRole: event.target.value as TeamMember["siteRole"] }))
                  }
                >
                  <option value="manager">{t("Manager")}</option>
                  <option value="chef">{t("Chef")}</option>
                  <option value="member">{t("Member")}</option>
                  <option value="viewer">{t("Viewer")}</option>
                </select>
              </label>
              <button type="submit" className="primary-button" disabled={teamBusy === "invite"}>
                {t(teamBusy === "invite" ? "Sending…" : "Invite")}
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
