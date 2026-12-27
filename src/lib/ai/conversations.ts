import "server-only";
import { writeAuditLog } from "@/lib/audit";
import { withUserContext, type DbTransaction } from "@/lib/db/tenant";
import { translate } from "./i18n";
import { normalizeAiLanguage as normalizeLanguage } from "./options";
import type {
  AiActionResult,
  AiConversationDetail,
  AiConversationSummary,
  AiMessageMetadata,
  AiMessageRole,
  AiStoredMessage,
} from "./types";

type ConversationRow = {
  id: string;
  title: string;
  created_at: string | Date;
  updated_at: string | Date;
};

type MessageRow = {
  id: string;
  role: AiMessageRole;
  content: string;
  metadata: unknown;
  created_at: string | Date;
};

const DEFAULT_TITLES = new Set([
  "New conversation",
  "Nouvelle conversation",
  "Ikiganiro gishya",
  "Mazungumzo mapya",
]);

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapConversation(row: ConversationRow): AiConversationSummary {
  return {
    id: row.id,
    title: row.title,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapMetadata(raw: unknown): AiMessageMetadata {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  return raw as AiMessageMetadata;
}

function mapMessage(row: MessageRow): AiStoredMessage {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    metadata: mapMetadata(row.metadata),
    createdAt: toIso(row.created_at),
  };
}

export class ConversationNotFoundError extends Error {
  constructor() {
    super("Conversation not found in this workspace for the current user.");
    this.name = "ConversationNotFoundError";
  }
}

export async function listConversations(
  userId: string,
  businessId: string,
): Promise<AiConversationSummary[]> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<ConversationRow[]>`
      select id, title, created_at, updated_at
      from public.ai_conversations
      where business_id = ${businessId}::uuid
        and user_id = ${userId}::uuid
        and archived_at is null
      order by updated_at desc, created_at desc
      limit 100
    `;
    return rows.map(mapConversation);
  });
}

export async function getConversationDetail(
  userId: string,
  businessId: string,
  conversationId: string,
): Promise<AiConversationDetail | null> {
  return withUserContext(userId, async (tx) => {
    const conversations = await tx<ConversationRow[]>`
      select id, title, created_at, updated_at
      from public.ai_conversations
      where business_id = ${businessId}::uuid
        and user_id = ${userId}::uuid
        and id = ${conversationId}::uuid
        and archived_at is null
      limit 1
    `;
    const conversation = conversations[0];
    if (!conversation) return null;

    const messages = await tx<MessageRow[]>`
      select id, role::text as role, content, metadata, created_at
      from public.ai_messages
      where business_id = ${businessId}::uuid
        and conversation_id = ${conversationId}::uuid
        and role in ('user', 'assistant', 'tool')
      order by created_at asc,
        case role when 'user' then 0 when 'assistant' then 1 else 2 end asc,
        id asc
      limit 300
    `;
    return {
      conversation: mapConversation(conversation),
      messages: messages.map(mapMessage),
    };
  });
}

export async function getConversationSummary(
  userId: string,
  businessId: string,
  conversationId: string,
): Promise<AiConversationSummary | null> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<ConversationRow[]>`
      select id, title, created_at, updated_at
      from public.ai_conversations
      where business_id = ${businessId}::uuid
        and user_id = ${userId}::uuid
        and id = ${conversationId}::uuid
        and archived_at is null
      limit 1
    `;
    return rows[0] ? mapConversation(rows[0]) : null;
  });
}

export async function getRecentConversationHistory(
  userId: string,
  businessId: string,
  conversationId: string,
  limit = 8,
): Promise<Array<{ role: "user" | "assistant"; content: string }>> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<MessageRow[]>`
      select id, role::text as role, content, metadata, created_at
      from public.ai_messages
      where business_id = ${businessId}::uuid
        and conversation_id = ${conversationId}::uuid
        and role in ('user', 'assistant')
      order by created_at desc,
        case role when 'assistant' then 0 else 1 end asc,
        id desc
      limit ${limit}
    `;
    return rows
      .reverse()
      .map((row) => ({
        role: row.role === "assistant" ? ("assistant" as const) : ("user" as const),
        content: row.content,
      }));
  });
}

export async function createConversation(
  userId: string,
  businessId: string,
  title: string,
): Promise<AiConversationSummary> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<ConversationRow[]>`
      insert into public.ai_conversations (business_id, user_id, title)
      values (${businessId}::uuid, ${userId}::uuid, ${title})
      returning id, title, created_at, updated_at
    `;
    const row = rows[0];
    await writeAuditLog(tx, {
      businessId,
      actorUserId: userId,
      action: "ai.conversation.created",
      entityType: "ai_conversation",
      entityId: row.id,
      metadata: { title },
    });
    return mapConversation(row);
  });
}

export async function renameConversation(
  userId: string,
  businessId: string,
  conversationId: string,
  title: string,
): Promise<AiConversationSummary | null> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<ConversationRow[]>`
      update public.ai_conversations
      set title = ${title}
      where business_id = ${businessId}::uuid
        and user_id = ${userId}::uuid
        and id = ${conversationId}::uuid
        and archived_at is null
      returning id, title, created_at, updated_at
    `;
    const row = rows[0];
    if (!row) return null;
    await writeAuditLog(tx, {
      businessId,
      actorUserId: userId,
      action: "ai.conversation.renamed",
      entityType: "ai_conversation",
      entityId: row.id,
      metadata: { title },
    });
    return mapConversation(row);
  });
}

export async function deleteConversation(
  userId: string,
  businessId: string,
  conversationId: string,
): Promise<boolean> {
  return withUserContext(userId, async (tx) => {
    const rows = await tx<Array<{ id: string; title: string }>>`
      delete from public.ai_conversations
      where business_id = ${businessId}::uuid
        and user_id = ${userId}::uuid
        and id = ${conversationId}::uuid
      returning id, title
    `;
    const row = rows[0];
    if (!row) return false;
    await writeAuditLog(tx, {
      businessId,
      actorUserId: userId,
      action: "ai.conversation.deleted",
      entityType: "ai_conversation",
      entityId: row.id,
      metadata: { title: row.title },
    });
    return true;
  });
}

export async function persistChatExchange(input: {
  userId: string;
  businessId: string;
  conversationId?: string;
  userContent: string;
  assistantContent: string;
  assistantMetadata: AiMessageMetadata;
  language: string;
  intent: string;
  provider: string;
}): Promise<{
  conversation: AiConversationSummary;
  userMessage: AiStoredMessage;
  assistantMessage: AiStoredMessage;
}> {
  const { userId, businessId, conversationId, userContent, assistantContent, assistantMetadata } = input;
  return withUserContext(userId, async (tx) => {
    let conversationRow: ConversationRow | undefined;

    if (conversationId) {
      const rows = await tx<ConversationRow[]>`
        select id, title, created_at, updated_at
        from public.ai_conversations
        where business_id = ${businessId}::uuid
          and user_id = ${userId}::uuid
          and id = ${conversationId}::uuid
          and archived_at is null
        limit 1
        for update
      `;
      conversationRow = rows[0];
      if (!conversationRow) throw new ConversationNotFoundError();

      if (DEFAULT_TITLES.has(conversationRow.title.trim())) {
        const autoTitle = userContent.trim().replace(/\s+/g, " ").slice(0, 60) || "New conversation";
        const updated = await tx<ConversationRow[]>`
          update public.ai_conversations
          set title = ${autoTitle}
          where business_id = ${businessId}::uuid
            and user_id = ${userId}::uuid
            and id = ${conversationId}::uuid
          returning id, title, created_at, updated_at
        `;
        if (updated[0]) conversationRow = updated[0];
      }
    } else {
      const autoTitle = userContent.trim().replace(/\s+/g, " ").slice(0, 60) || "New conversation";
      const inserted = await tx<ConversationRow[]>`
        insert into public.ai_conversations (business_id, user_id, title)
        values (${businessId}::uuid, ${userId}::uuid, ${autoTitle})
        returning id, title, created_at, updated_at
      `;
      conversationRow = inserted[0];
      await writeAuditLog(tx, {
        businessId,
        actorUserId: userId,
        action: "ai.conversation.created",
        entityType: "ai_conversation",
        entityId: conversationRow.id,
        metadata: { title: autoTitle },
      });
    }

    const conversation = conversationRow;
    const targetConversationId = conversation.id;

    const userRows = await tx<MessageRow[]>`
      insert into public.ai_messages (business_id, conversation_id, role, content, metadata)
      values (
        ${businessId}::uuid,
        ${targetConversationId}::uuid,
        'user'::public.ai_message_role,
        ${userContent},
        '{}'::jsonb
      )
      returning id, role::text as role, content, metadata, created_at
    `;

    const assistantRows = await tx<MessageRow[]>`
      insert into public.ai_messages (business_id, conversation_id, role, content, metadata)
      values (
        ${businessId}::uuid,
        ${targetConversationId}::uuid,
        'assistant'::public.ai_message_role,
        ${assistantContent},
        ${JSON.stringify(assistantMetadata)}::jsonb
      )
      returning id, role::text as role, content, metadata, created_at
    `;

    const touched = await tx<ConversationRow[]>`
      update public.ai_conversations
      set updated_at = now()
      where business_id = ${businessId}::uuid
        and user_id = ${userId}::uuid
        and id = ${targetConversationId}::uuid
      returning id, title, created_at, updated_at
    `;

    await writeAuditLog(tx, {
      businessId,
      actorUserId: userId,
      action: "ai.message.sent",
      entityType: "ai_conversation",
      entityId: targetConversationId,
      metadata: {
        intent: input.intent,
        language: input.language,
        provider: input.provider,
        assistant_message_id: assistantRows[0].id,
        grounded: assistantMetadata.grounded ?? false,
      },
    });

    return {
      conversation: mapConversation(touched[0] ?? conversation),
      userMessage: mapMessage(userRows[0]),
      assistantMessage: mapMessage(assistantRows[0]),
    };
  });
}

export async function appendToolMessage(input: {
  userId: string;
  businessId: string;
  conversationId: string;
  content: string;
  metadata: AiMessageMetadata;
}): Promise<AiStoredMessage> {
  return withUserContext(input.userId, async (tx) => {
    const conversations = await tx<Array<{ id: string }>>`
      select id from public.ai_conversations
      where business_id = ${input.businessId}::uuid
        and user_id = ${input.userId}::uuid
        and id = ${input.conversationId}::uuid
        and archived_at is null
      limit 1
    `;
    if (!conversations[0]) throw new ConversationNotFoundError();
    const rows = await tx<MessageRow[]>`
      insert into public.ai_messages (business_id, conversation_id, role, content, metadata)
      values (
        ${input.businessId}::uuid,
        ${input.conversationId}::uuid,
        'tool'::public.ai_message_role,
        ${input.content},
        ${JSON.stringify(input.metadata)}::jsonb
      )
      returning id, role::text as role, content, metadata, created_at
    `;
    await tx`
      update public.ai_conversations
      set updated_at = now()
      where business_id = ${input.businessId}::uuid
        and user_id = ${input.userId}::uuid
        and id = ${input.conversationId}::uuid
    `;
    return mapMessage(rows[0]);
  });
}

export async function getOwnedAssistantMessage(
  tx: DbTransaction,
  input: {
    userId: string;
    businessId: string;
    conversationId: string;
    messageId: string;
  },
): Promise<{ id: string; role: AiMessageRole; content: string; metadata: AiMessageMetadata } | null> {
  const rows = await tx<MessageRow[]>`
    select m.id, m.role::text as role, m.content, m.metadata, m.created_at
    from public.ai_messages m
    join public.ai_conversations c
      on c.id = m.conversation_id and c.business_id = m.business_id
    where m.business_id = ${input.businessId}::uuid
      and m.conversation_id = ${input.conversationId}::uuid
      and m.id = ${input.messageId}::uuid
      and c.user_id = ${input.userId}::uuid
    limit 1
  `;
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    metadata: mapMetadata(row.metadata),
  };
}

export class AiActionError extends Error {
  readonly code: "not_found" | "forbidden" | "invalid";

  constructor(code: "not_found" | "forbidden" | "invalid", message: string) {
    super(message);
    this.name = "AiActionError";
    this.code = code;
  }
}

export type PendingActionDecisionResult = {
  actionResult: AiActionResult;
  toolMessage: AiStoredMessage;
  alreadyProcessed: boolean;
  taskId?: string;
};

export async function resolvePendingAiAction(input: {
  userId: string;
  businessId: string;
  conversationId: string;
  messageId: string;
  decision: "confirm" | "cancel";
  can: (permission: string) => boolean;
  fallbackLanguage?: string | null;
}): Promise<PendingActionDecisionResult> {
  const { userId, businessId, conversationId, messageId, decision } = input;
  return withUserContext(userId, async (tx) => {
    // Serialize decisions on the same conversation so a double click cannot create two tasks.
    const conversationRows = await tx<Array<{ id: string }>>`
      select id from public.ai_conversations
      where business_id = ${businessId}::uuid
        and user_id = ${userId}::uuid
        and id = ${conversationId}::uuid
        and archived_at is null
      limit 1
      for update
    `;
    if (!conversationRows[0]) {
      throw new AiActionError("not_found", "Conversation not found in this workspace for the current user.");
    }

    const message = await getOwnedAssistantMessage(tx, {
      userId,
      businessId,
      conversationId,
      messageId,
    });
    const pending = message?.metadata.pendingAction;
    if (!message || message.role !== "assistant" || !pending || pending.type !== "create_task") {
      throw new AiActionError("invalid", "This proposed action is no longer available.");
    }

    const language = normalizeLanguage(message.metadata.language ?? input.fallbackLanguage ?? "en");

    const existingRows = await tx<
      Array<{ id: string; content: string; metadata: unknown; created_at: string | Date }>
    >`
      select id, content, metadata, created_at
      from public.ai_messages
      where business_id = ${businessId}::uuid
        and conversation_id = ${conversationId}::uuid
        and role = 'tool'
        and metadata->'actionResult'->>'actionId' = ${pending.id}
      order by created_at asc, id asc
      limit 1
    `;
    const existing = existingRows[0];
    if (existing) {
      const stored = mapMetadata(existing.metadata).actionResult;
      if (stored) {
        return {
          actionResult: stored,
          toolMessage: mapMessage({
            id: existing.id,
            role: "tool",
            content: existing.content,
            metadata: existing.metadata,
            created_at: existing.created_at,
          }),
          alreadyProcessed: true,
          taskId: stored.entityId,
        };
      }
    }

    if (decision === "cancel") {
      const result: AiActionResult = {
        actionId: pending.id,
        status: "cancelled",
        message: translate(language, "actionTaskCancelled"),
      };
      const toolRows = await tx<MessageRow[]>`
        insert into public.ai_messages (business_id, conversation_id, role, content, metadata)
        values (
          ${businessId}::uuid,
          ${conversationId}::uuid,
          'tool'::public.ai_message_role,
          ${result.message ?? "Action cancelled."},
          ${JSON.stringify({ actionResult: result })}::jsonb
        )
        returning id, role::text as role, content, metadata, created_at
      `;
      await tx`
        update public.ai_conversations
        set updated_at = now()
        where business_id = ${businessId}::uuid
          and user_id = ${userId}::uuid
          and id = ${conversationId}::uuid
      `;
      await writeAuditLog(tx, {
        businessId,
        actorUserId: userId,
        action: "ai.action.cancelled",
        entityType: "ai_message",
        entityId: messageId,
        metadata: {
          actionId: pending.id,
          actionType: pending.type,
          conversationId,
        },
      });
      return {
        actionResult: result,
        toolMessage: mapMessage(toolRows[0]),
        alreadyProcessed: false,
      };
    }

    if (!input.can("ai.use") || !input.can("business.view")) {
      throw new AiActionError("forbidden", translate(language, "actionPermissionDenied"));
    }

    const title = pending.title.trim().slice(0, 200);
    if (title.length === 0) {
      throw new AiActionError("invalid", translate(language, "actionFailed"));
    }
    const description = (pending.description ?? "").trim().slice(0, 2000) || null;

    const taskRows = await tx<Array<{ id: string }>>`
      insert into public.tasks (
        business_id, title, description, priority, created_by
      )
      values (
        ${businessId}::uuid,
        ${title},
        ${description},
        'normal',
        ${userId}::uuid
      )
      returning id
    `;
    const taskId = taskRows[0].id;

    await writeAuditLog(tx, {
      businessId,
      actorUserId: userId,
      action: "task.created",
      entityType: "task",
      entityId: taskId,
      metadata: { title, priority: "normal", source: "ai_assistant", actionId: pending.id },
    });

    const result: AiActionResult = {
      actionId: pending.id,
      status: "confirmed",
      entityId: taskId,
      message: translate(language, "actionTaskCreated", { title }),
    };
    const toolRows = await tx<MessageRow[]>`
      insert into public.ai_messages (business_id, conversation_id, role, content, metadata)
      values (
        ${businessId}::uuid,
        ${conversationId}::uuid,
        'tool'::public.ai_message_role,
        ${result.message ?? "Task created."},
        ${JSON.stringify({ actionResult: result, taskId })}::jsonb
      )
      returning id, role::text as role, content, metadata, created_at
    `;
    await tx`
      update public.ai_conversations
      set updated_at = now()
      where business_id = ${businessId}::uuid
        and user_id = ${userId}::uuid
        and id = ${conversationId}::uuid
    `;
    await writeAuditLog(tx, {
      businessId,
      actorUserId: userId,
      action: "ai.action.confirmed",
      entityType: "ai_message",
      entityId: messageId,
      metadata: {
        actionId: pending.id,
        actionType: pending.type,
        conversationId,
        taskId,
        title,
      },
    });

    return {
      actionResult: result,
      toolMessage: mapMessage(toolRows[0]),
      alreadyProcessed: false,
      taskId,
    };
  });
}
