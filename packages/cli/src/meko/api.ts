import { CliError } from "../errors.js";
import type { MekoClient } from "./client.js";
import { extractConversationId, extractDatapackId } from "./parse.js";

export interface SearchArgs {
  query: string;
  datapackId: string;
  limit: number;
  agentId: string;
}

export interface AddArgs {
  text: string;
  datapackId: string;
  agentId: string;
  metadata: Record<string, string>;
}

export interface ListArgs {
  datapackId?: string;
  page: number;
  pageSize: number;
}

/**
 * Typed calls over the generic MekoClient. Meko 3.x needs a conversation for almost every tool, so the first call
 * in a CLI invocation creates one and reuses it. Each invocation is one conversation.
 */
export class MekoApi {
  private conversationId: Promise<string> | undefined;

  constructor(private readonly client: MekoClient) {}

  conversation(agentId: string, title: string): Promise<string> {
    this.conversationId ??= (async () => {
      const result = await this.client.callTool("conversation_create", { title: title.slice(0, 120), agent_id: agentId });
      const id = extractConversationId(result);
      if (!id) {
        throw new CliError("Meko created a conversation but the response had no id Baton could find. Re-run with --debug.");
      }
      return id;
    })();
    return this.conversationId;
  }

  async createDatapack(name: string, agentId = "baton"): Promise<string> {
    // The schema marks only `name` as required, but the live server also demands a conversation.
    const conversationId = await this.conversation(agentId, `baton init: ${name}`);
    const result = await this.client.callTool("datapack_create", { name, conversation_id: conversationId });
    const id = extractDatapackId(result);
    if (!id) {
      throw new CliError("Meko created a datapack but the response had no id Baton could find. Re-run with --debug to see the raw shape.");
    }
    return id;
  }

  /** Datapacks visible to this key whose name matches exactly (Meko names are unique per account). */
  async findDatapackByName(name: string, agentId = "baton"): Promise<string | undefined> {
    const conversationId = await this.conversation(agentId, `baton init: ${name}`);
    const result = await this.client.callTool("datapack_list", { conversation_id: conversationId, query: name, limit: 50 });
    const items = Array.isArray(result) ? result : ((result as { items?: unknown[] })?.items ?? []);
    for (const item of items as Array<Record<string, unknown>>) {
      if (item.datapack_name === name && typeof item.datapack_id === "string") return item.datapack_id;
    }
    return undefined;
  }

  async contextSearch(args: SearchArgs): Promise<unknown> {
    const conversationId = await this.conversation(args.agentId, `baton recall: ${args.query}`);
    return this.client.callTool("context_search", {
      query: args.query,
      conversation_id: conversationId,
      datapack_id: args.datapackId,
      limit: args.limit,
      agent_id: args.agentId,
    });
  }

  async memoryAdd(args: AddArgs): Promise<unknown> {
    const conversationId = await this.conversation(args.agentId, "baton note");
    return this.client.callTool("memory_add", {
      text: args.text,
      conversation_id: conversationId,
      datapack_id: args.datapackId,
      agent_id: args.agentId,
      // Meko rejects an object here: metadata has to be a JSON string.
      metadata: JSON.stringify(args.metadata),
    });
  }

  async memoryGetAll(agentId: string, args: ListArgs): Promise<unknown> {
    const conversationId = await this.conversation(agentId, "baton memories");
    const call: Record<string, unknown> = { conversation_id: conversationId, page: args.page, page_size: args.pageSize };
    if (args.datapackId) call.datapack_id = args.datapackId;
    return this.client.callTool("memory_get_all", call);
  }

  async memoryPromote(agentId: string, memoryIds: string[], datapackId?: string): Promise<unknown> {
    const conversationId = await this.conversation(agentId, "baton promote");
    const call: Record<string, unknown> = { conversation_id: conversationId, memory_ids: memoryIds };
    if (datapackId) call.datapack_id = datapackId;
    return this.client.callTool("memory_promote", call);
  }

  close(): Promise<void> {
    return this.client.close();
  }
}
