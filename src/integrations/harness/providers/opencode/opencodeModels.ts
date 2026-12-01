import {
  modelContextWindow,
  nativeModelId,
} from "../../../../features/sessions/model/models";
import { asRecord, stringField } from "./opencodeProtocol";

export { nativeModelId };

/** Window of the model carried by a v2 event's `model` property. */
export function contextWindowFor(
  properties: Record<string, unknown>,
): number | undefined {
  const model = asRecord(properties.model);
  const providerID = stringField(model, "providerID");
  const modelID = stringField(model, "id");
  return providerID && modelID
    ? contextWindowForModel(providerID, modelID)
    : undefined;
}

export function contextWindowForModel(
  providerID: string,
  modelID: string,
): number | undefined {
  return modelContextWindow(`opencode:${providerID}/${modelID}`);
}
