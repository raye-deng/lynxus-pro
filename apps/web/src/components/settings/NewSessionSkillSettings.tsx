import {
  AuthSettingsWriteScope,
  supportsSessionSkills,
  type EnvironmentId,
  type NewSessionSkillsListInput,
  type NewSessionSkillsListResult,
} from "@lynxus-pro/contracts";
import type { SidebarProjectGroupMember } from "../../sidebarProjectGrouping";
import { T, useGT } from "gt-react";
import { useRef, useState } from "react";
import { useEnvironmentProviders } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { SettingsRow, SettingsSection } from "./settingsLayout";

type Panel = Extract<NewSessionSkillsListResult, { status: "ready" }>["panel"];

export function NewSessionSkillSettingsButton(
  props: NewSessionSkillsListInput & {
    readonly environmentId: EnvironmentId;
    readonly readOnly?: boolean;
  },
) {
  const gt = useGT();
  const canWrite =
    useEnvironmentScope(props.environmentId, AuthSettingsWriteScope) && !props.readOnly;
  const read = useAtomCommand(serverEnvironment.listNewSessionSkills, { reportFailure: false });
  const write = useAtomCommand(serverEnvironment.setNewSessionSkills, { reportFailure: false });
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [filter, setFilter] = useState("");
  const [changes, setChanges] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [message, setMessage] = useState("");
  const sequence = useRef(0);
  const saving = useRef(false);
  const scope = { instanceId: props.instanceId, projectId: props.projectId };
  const load = async (after = "") => {
    const token = ++sequence.current;
    setPending(true);
    setMessage("");
    setChanges(new Map());
    setPanel(null);
    const response = await read({ environmentId: props.environmentId, input: scope });
    if (sequence.current !== token) return;
    setPending(false);
    if (response._tag === "Success" && response.value.status === "ready") {
      setPanel(response.value.panel);
      setMessage(after);
    } else setMessage(gt("Skills could not be loaded for this configuration."));
  };
  const save = async () => {
    if (!panel || !canWrite || changes.size === 0 || saving.current) return;
    saving.current = true;
    setPending(true);
    setMessage("");
    try {
      const response = await write({
        environmentId: props.environmentId,
        input: {
          ...scope,
          scopeKey: panel.scopeKey,
          expectedRevision: panel.revision,
          changes: [...changes].map(([id, enabled]) => ({ id, enabled })),
        },
      });
      if (response._tag === "Success" && response.value.status === "saved") {
        await load(gt("Saved for new sessions."));
      } else if (response._tag === "Success" && response.value.status === "conflict") {
        await load(gt("Settings changed elsewhere. Review the current settings before saving."));
      } else {
        setMessage(gt("Could not save new-session skills."));
      }
    } finally {
      saving.current = false;
      setPending(false);
    }
  };
  const term = filter.trim().toLocaleLowerCase();
  const rows =
    panel?.rows.filter(
      (row) =>
        !term ||
        row.label.toLocaleLowerCase().includes(term) ||
        row.description?.toLocaleLowerCase().includes(term),
    ) ?? [];
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setFilter("");
          setOpen(true);
          void load();
        }}
      >
        <T>New-session skills</T>
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !saving.current) {
            ++sequence.current;
            setOpen(false);
          }
        }}
      >
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {props.projectId === null
                ? gt("Global skills for new sessions")
                : gt("Project skills for new sessions")}
            </DialogTitle>
            <DialogDescription>
              <T>
                Saved defaults apply only to sessions created after saving. Existing sessions are
                unchanged.
              </T>
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex min-h-0 flex-col gap-3" aria-busy={pending}>
              {panel && (
                <>
                  <Input
                    value={filter}
                    onChange={(event) => setFilter(event.currentTarget.value)}
                    aria-label={gt("Search skills")}
                    placeholder={gt("Search skills")}
                  />
                  <div className="max-h-[min(48vh,26rem)] space-y-1 overflow-y-auto">
                    {rows.map((row) => (
                      <label
                        key={row.id}
                        className="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2"
                      >
                        <input
                          type="checkbox"
                          checked={changes.get(row.id) ?? row.enabled}
                          disabled={
                            pending ||
                            !row.editable ||
                            !canWrite ||
                            (changes.size >= 200 && !changes.has(row.id))
                          }
                          onChange={(event) => {
                            const next = new Map(changes);
                            if (event.currentTarget.checked === row.enabled) next.delete(row.id);
                            else next.set(row.id, event.currentTarget.checked);
                            setChanges(next);
                          }}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{row.label}</span>
                          {row.description && (
                            <span className="line-clamp-2 text-xs text-muted-foreground">
                              {row.description}
                            </span>
                          )}
                        </span>
                      </label>
                    ))}
                    {!rows.length && (
                      <p className="text-sm text-muted-foreground">
                        <T>No matching skills</T>
                      </p>
                    )}
                  </div>
                  {canWrite && (
                    <Button
                      className="self-end"
                      onClick={() => void save()}
                      disabled={!changes.size || pending}
                    >
                      <T>Save skill defaults</T>
                    </Button>
                  )}
                </>
              )}
              <p aria-live="polite" className="text-sm text-muted-foreground">
                {pending ? gt("Working…") : message}
              </p>
              {!panel && !pending && (
                <Button variant="outline" onClick={() => void load()}>
                  <T>Reload skills</T>
                </Button>
              )}
            </div>
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </>
  );
}

export function ProjectNewSessionSkillsSettings(props: {
  readonly members: ReadonlyArray<SidebarProjectGroupMember>;
}) {
  const gt = useGT();
  const providersByEnvironment = useEnvironmentProviders();
  const instances = props.members.flatMap((member) =>
    (providersByEnvironment.get(member.environmentId) ?? []).flatMap((provider) =>
      provider.enabled && provider.installed && supportsSessionSkills(provider.driver)
        ? [{ member, provider }]
        : [],
    ),
  );
  if (!instances.length) return null;
  return (
    <SettingsSection title={gt("New-session project skills")}>
      {instances.map(({ member, provider }) => (
        <SettingsRow
          key={JSON.stringify([member.environmentId, member.id, provider.instanceId])}
          title={provider.displayName ?? (provider.driver === "codex" ? "Codex" : "Claude")}
          description={
            member.environmentLabel
              ? `${member.environmentLabel} · ${member.workspaceRoot}`
              : member.workspaceRoot
          }
          control={
            <NewSessionSkillSettingsButton
              environmentId={member.environmentId}
              projectId={member.id}
              instanceId={provider.instanceId}
            />
          }
        />
      ))}
    </SettingsSection>
  );
}
