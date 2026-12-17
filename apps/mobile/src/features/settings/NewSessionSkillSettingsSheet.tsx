import type {
  EnvironmentId,
  NewSessionSkillsListInput,
  NewSessionSkillsListResult,
} from "@lynxus-pro/contracts";
import { T, useGT } from "gt-react-native";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { Sheet } from "../../components/ui/Sheet";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";

type Panel = Extract<NewSessionSkillsListResult, { status: "ready" }>["panel"];

export function NewSessionSkillSettingsSheet(
  props: NewSessionSkillsListInput & {
    readonly environmentId: EnvironmentId;
    readonly canSave: boolean;
    readonly onClose: () => void;
  },
) {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const list = useAtomCommand(serverEnvironment.listNewSessionSkills, { reportFailure: false });
  const save = useAtomCommand(serverEnvironment.setNewSessionSkills, { reportFailure: false });
  const [panel, setPanel] = useState<Panel | null>(null);
  const [pending, setPending] = useState(true);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"idle" | "unavailable" | "conflict" | "saved">("idle");
  const saving = useRef(false);

  const load = async (signal?: AbortSignal) => {
    setPending(true);
    setStatus("idle");
    setPanel(null);
    setSelected(new Set());
    const result = await list(
      {
        environmentId: props.environmentId,
        input: { projectId: props.projectId, instanceId: props.instanceId },
      },
      signal ? { signal } : undefined,
    );
    if (signal?.aborted) return;
    if (result._tag === "Success" && result.value.status === "ready") setPanel(result.value.panel);
    else setStatus("unavailable");
    setPending(false);
  };

  const start = useEffectEvent(load);
  useEffect(() => {
    const controller = new AbortController();
    void start(controller.signal);
    return () => controller.abort();
  }, [props.environmentId, props.projectId, props.instanceId]);

  const apply = async (enabled: boolean) => {
    if (!panel || !props.canSave || pending || saving.current) return;
    const changes = panel.rows
      .filter((row) => row.editable && selected.has(row.id) && row.enabled !== enabled)
      .map(({ id }) => ({ id, enabled }));
    if (!changes.length) return;
    saving.current = true;
    setPending(true);
    try {
      const result = await save({
        environmentId: props.environmentId,
        input: {
          projectId: props.projectId,
          instanceId: props.instanceId,
          scopeKey: panel.scopeKey,
          expectedRevision: panel.revision,
          changes,
        },
      });
      setSelected(new Set());
      if (result._tag === "Success" && result.value.status === "saved") {
        await load();
        setStatus("saved");
      } else {
        setPanel(null);
        setStatus(
          result._tag === "Success" && result.value.status === "conflict"
            ? "conflict"
            : "unavailable",
        );
      }
    } finally {
      saving.current = false;
      setPending(false);
    }
  };
  const rows = panel?.rows ?? [];
  const filter = query.trim().toLocaleLowerCase();
  const shown = rows.filter(
    (row) =>
      !filter ||
      row.label.toLocaleLowerCase().includes(filter) ||
      row.description?.toLocaleLowerCase().includes(filter),
  );
  const canEnable = rows.some((row) => row.editable && selected.has(row.id) && !row.enabled);
  const canDisable = rows.some((row) => row.editable && selected.has(row.id) && row.enabled);
  return (
    <Sheet
      title={
        props.projectId === null
          ? gt("Global skills for new sessions")
          : gt("Project skills for new sessions")
      }
      onClose={() => {
        if (!saving.current) props.onClose();
      }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          gap: 12,
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: Math.max(20, insets.bottom),
        }}
      >
        <Text className="text-sm text-muted-foreground">
          <T>
            Saved defaults apply only to sessions created after saving. Existing sessions are
            unchanged.
          </T>
        </Text>
        {pending && <ActivityIndicator />}
        {panel && (
          <>
            <TextInput
              value={query}
              onChangeText={setQuery}
              accessibilityLabel={gt("Search skills")}
              placeholder={gt("Search skills")}
              className="rounded-xl border border-border px-3 py-2 text-foreground"
            />
            {([props.projectId === null ? "global" : "project"] as const).map((group) => {
              const matching = shown;
              if (!matching.length) return null;
              return (
                <View key={group} className="gap-1">
                  <Text className="text-xs font-semibold text-muted-foreground">
                    {group === "project" ? gt("Project skills") : gt("Global skills")}
                  </Text>
                  {matching.map((row) => (
                    <Pressable
                      key={row.id}
                      accessibilityRole="checkbox"
                      accessibilityState={{
                        checked: selected.has(row.id),
                        disabled: !props.canSave || !row.editable || pending,
                      }}
                      disabled={!props.canSave || !row.editable || pending}
                      onPress={() =>
                        setSelected((previous) => {
                          const next = new Set(previous);
                          if (!next.delete(row.id) && next.size < 200) next.add(row.id);
                          return next;
                        })
                      }
                      className="min-h-12 flex-row items-center gap-3 rounded-lg border border-border px-3 py-2"
                    >
                      <Text className="w-5 text-primary">
                        {row.editable ? (selected.has(row.id) ? "☑" : "☐") : "·"}
                      </Text>
                      <View className="min-w-0 flex-1">
                        <Text className="text-sm">{row.label}</Text>
                        {row.description && (
                          <Text className="text-xs text-muted-foreground" numberOfLines={2}>
                            {row.description}
                          </Text>
                        )}
                      </View>
                      <Text className="text-xs text-muted-foreground">
                        {row.enabled ? gt("Enabled") : gt("Disabled")}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              );
            })}
            {shown.length === 0 && (
              <Text className="text-sm text-muted-foreground">
                <T>No matching skills</T>
              </Text>
            )}
            <View className="flex-row flex-wrap justify-end gap-2">
              <Button
                tone="secondary"
                label={gt("Enable selected")}
                onPress={() => void apply(true)}
                disabled={!props.canSave || pending || !canEnable}
              />
              <Button
                label={gt("Disable selected")}
                onPress={() => void apply(false)}
                disabled={!props.canSave || pending || !canDisable}
              />
            </View>
          </>
        )}
        {status !== "idle" && (
          <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
            {status === "saved"
              ? gt("Saved for new sessions.")
              : status === "conflict"
                ? gt("The selection changed. Reload before editing.")
                : gt("Could not load or save skill defaults.")}
          </Text>
        )}
        {!panel && !pending && (
          <Button tone="secondary" label={gt("Reload skills")} onPress={() => void load()} />
        )}
      </ScrollView>
    </Sheet>
  );
}
