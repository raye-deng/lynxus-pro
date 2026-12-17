import {
  AuthSettingsWriteScope,
  type EnvironmentId,
  type NewSessionSkillsListInput,
} from "@lynxus-pro/contracts";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { ListActionRow } from "../../components/ui/ListActionRow";
import { useEnvironmentScope } from "../../state/session";
import { NewSessionSkillSettingsSheet } from "./NewSessionSkillSettingsSheet";

export function NewSessionSkillSettingsRow(
  props: NewSessionSkillsListInput & {
    readonly environmentId: EnvironmentId;
    readonly label: string;
    readonly description?: string;
  },
) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const canSave = useEnvironmentScope(props.environmentId, AuthSettingsWriteScope);
  return (
    <>
      <ListActionRow
        label={props.label}
        description={props.description ?? gt("Applies only to new sessions")}
        onPress={() => setOpen(true)}
      />
      {open && (
        <NewSessionSkillSettingsSheet
          environmentId={props.environmentId}
          instanceId={props.instanceId}
          projectId={props.projectId}
          canSave={canSave}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
