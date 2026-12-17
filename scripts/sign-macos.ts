// @effect-diagnostics nodeBuiltinImport:off - codesign needs a numeric address to select IPv4.
import { lookup } from "node:dns/promises";
import { sign as signApplication, type SignOptions } from "@electron/osx-sign";

export default async function sign(options: SignOptions): Promise<void> {
  const signing = { ...options, batchCodesignCalls: true };
  try {
    await signApplication(signing);
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !error.message.includes("The timestamp service is not available")
    ) {
      throw error;
    }

    // Some runners can reach Apple's timestamp service only over IPv4.
    const { address } = await lookup("timestamp.apple.com", { family: 4 });
    await signApplication({
      ...signing,
      optionsForFile(file, context) {
        const config = options.optionsForFile?.(file, context);
        return { ...config, timestamp: config?.timestamp ?? `http://${address}/ts01` };
      },
    });
  }
}
