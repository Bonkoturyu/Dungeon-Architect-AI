import { generateOpenAIIntent } from './cloud-intent-adapter.js';
import { generateOpenAIRoomDesign } from './room-design-adapter.js';
import { generateOpenAIEditCommand } from './openai-edit-command-adapter.js';

// The existing domain validators remain the source of acceptance. Only the
// verified Nebius transport uses these wrappers; fallback never uses them.
function withNebiusProvenance(result) {
  if (!result?.ok || !result.meta) return result;
  return {...result,meta:{...result.meta,provider:'nebius'}};
}

export async function generateNebiusIntent(prompt, options) {
  return withNebiusProvenance(await generateOpenAIIntent(prompt,options));
}
export async function generateNebiusRoomDesign(prompt, options) {
  return withNebiusProvenance(await generateOpenAIRoomDesign(prompt,options));
}
export async function generateNebiusEditCommand(prompt, context, options) {
  return withNebiusProvenance(await generateOpenAIEditCommand(prompt,context,options));
}
