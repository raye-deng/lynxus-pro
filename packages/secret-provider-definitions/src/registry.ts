import { makeSecretProviderDefinitionRegistry } from "@lynxus-pro/secret-provider-core/shared/definition";
import * as OnePassword from "@lynxus-pro/secret-provider-onepassword/shared/definition";

export const builtInSecretProviderDefinitions = makeSecretProviderDefinitionRegistry([
  OnePassword.definition,
]);
