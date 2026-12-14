// ==========================================
// Calls from this backend TO the ai-support-service
// ==========================================
// Used only for things the backend cannot do itself any more:
//   - push a live event to staff browsers (refund updated)
//   - disconnect a staff member whose access was removed
//   - return the chats of a removed staff member to the waiting queue
// If AI_SERVICE_URL is empty, the old built-in chat is used and nothing is sent.
const REQUEST_TIMEOUT_MS = 5000;

function isEnabled() {
  return Boolean(process.env.AI_SERVICE_URL);
}



async function post(path, body) {
  const baseUrl = String(process.env.AI_SERVICE_URL).replace(/\/+$/, "");

  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-service-key": process.env.AI_INTERNAL_KEY || "",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`AI service answered ${response.status}`);
  }

  return response.json().catch(() => {
    return {};
  });
}



// Live events must never break a real action, so errors are only logged.
function emit(room, event, payload) {
  post("/internal/emit", {
    room,
    event,
    payload,
  }).catch((error) => {
    console.error("Could not push live event to AI service:", error.message);
  });
}



function disconnectUser(userId) {
  post("/internal/disconnect-user", { userId: String(userId) }).catch(
    (error) => {
      console.error("Could not disconnect user in AI service:", error.message);
    }
  );
}



// Returns how many chats were released (0 if the AI service could not be reached).
async function releaseAgentChats(agentId, reason) {
  try {
    const result = await post("/internal/release-agent-chats", {
      agentId: String(agentId),
      reason,
    });
    return result.released || 0;
  } catch (error) {
    console.error("Could not release agent chats:", error.message);
    return 0;
  }
}



module.exports = {
  isEnabled,
  emit,
  disconnectUser,
  releaseAgentChats,
};
