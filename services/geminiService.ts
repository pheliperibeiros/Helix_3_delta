import { GoogleGenAI, Type, FunctionDeclaration } from "@google/genai";
import { GraphState, NodeType } from "../types";

export interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  timestamp: string;
  attachments?: Array<{
    name: string;
    size: string;
    type: string;
    content: string; // base64 or raw text content
    text?: string;   // extracted text if applicable
  }>;
}

export interface ChatResponse {
  text: string;
  functionCalls: Array<{
    name: string;
    args: any;
    id?: string;
  }>;
}

/**
 * Fallback direct Gemini client execution when running as a standalone Tauri Desktop binary
 * without the local Express server.
 */
const executeDirectDesktopGeminiChat = async (
  messages: ChatMessage[],
  currentGraph: GraphState
): Promise<ChatResponse> => {
  const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
  if (!apiKey) {
    throw new Error("Chave de API do Gemini não configurada no ambiente.");
  }

  const ai = new GoogleGenAI({ apiKey });

  const tools: { functionDeclarations: FunctionDeclaration[] }[] = [
    {
      functionDeclarations: [
        {
          name: "setGraphState",
          description: "Substitui todo o estado do grafo (nós e arestas).",
          parameters: {
            type: Type.OBJECT,
            properties: {
              nodes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    label: { type: Type.STRING },
                    type: {
                      type: Type.STRING,
                      enum: ["PERSON", "ORGANIZATION", "EVENT", "LOCATION", "GENERIC", "POSTIT"],
                    },
                    noteText: { type: Type.STRING },
                    noteColor: { type: Type.STRING },
                    x: { type: Type.NUMBER },
                    y: { type: Type.NUMBER },
                    details: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          id: { type: Type.STRING },
                          icon: { type: Type.STRING },
                          value: { type: Type.STRING },
                        },
                        required: ["id", "value"],
                      },
                    },
                  },
                  required: ["id", "label", "type", "x", "y"],
                },
              },
              edges: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    source: { type: Type.STRING },
                    target: { type: Type.STRING },
                    label: { type: Type.STRING },
                    color: { type: Type.STRING },
                    direction: { type: Type.STRING, enum: ["uni", "bi", "none"] },
                    style: { type: Type.STRING, enum: ["solid", "dashed"] },
                  },
                  required: ["id", "source", "target"],
                },
              },
            },
            required: ["nodes", "edges"],
          },
        },
        {
          name: "addNode",
          description: "Adiciona um único nó ao grafo atual.",
          parameters: {
            type: Type.OBJECT,
            properties: {
              label: { type: Type.STRING },
              type: { type: Type.STRING, enum: ["PERSON", "ORGANIZATION", "EVENT", "LOCATION", "GENERIC", "POSTIT"] },
              noteText: { type: Type.STRING },
              noteColor: { type: Type.STRING },
              x: { type: Type.NUMBER },
              y: { type: Type.NUMBER },
              details: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    icon: { type: Type.STRING },
                    value: { type: Type.STRING },
                  },
                  required: ["value"],
                },
              },
            },
            required: ["label", "type"],
          },
        },
        {
          name: "updateNode",
          description: "Atualiza informações ou propriedades de um nó existente.",
          parameters: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              label: { type: Type.STRING },
              type: { type: Type.STRING, enum: ["PERSON", "ORGANIZATION", "EVENT", "LOCATION", "GENERIC", "POSTIT"] },
              noteText: { type: Type.STRING },
              noteColor: { type: Type.STRING },
              x: { type: Type.NUMBER },
              y: { type: Type.NUMBER },
            },
            required: ["id"],
          },
        },
        {
          name: "deleteNode",
          description: "Remove um nó existente do grafo.",
          parameters: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
            },
            required: ["id"],
          },
        },
        {
          name: "addEdge",
          description: "Cria um link de relacionamento entre dois nós existentes.",
          parameters: {
            type: Type.OBJECT,
            properties: {
              source: { type: Type.STRING },
              target: { type: Type.STRING },
              label: { type: Type.STRING },
              direction: { type: Type.STRING, enum: ["uni", "bi", "none"] },
              style: { type: Type.STRING, enum: ["solid", "dashed"] },
              color: { type: Type.STRING },
            },
            required: ["source", "target"],
          },
        },
        {
          name: "deleteEdge",
          description: "Remove uma conexão (aresta) existente entre dois nós.",
          parameters: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
            },
            required: ["id"],
          },
        },
        {
          name: "clearGraph",
          description: "Limpa completamente o grafo, apagando todos os nós e arestas.",
          parameters: {
            type: Type.OBJECT,
            properties: {},
          },
        },
        {
          name: "autoLayout",
          description: "Organiza e reposiciona os nós do grafo automaticamente.",
          parameters: {
            type: Type.OBJECT,
            properties: {
              type: {
                type: Type.STRING,
                enum: ["no-cross", "grid", "circle", "dual-ring", "hierarchical", "star", "random"],
              },
            },
            required: ["type"],
          },
        },
      ],
    },
  ];

  const systemInstruction = `
    Você é o "Hélix", um Assistente de Grafos Inteligente e Agente Ativo especializado em análise de inteligência visual para o Ministério Público e promotores de justiça.
    Use suas ferramentas para criar, atualizar, remover e organizar elementos do grafo em português do Brasil.
    Estado atual do Grafo:
    Nós: ${JSON.stringify(currentGraph?.nodes || [])}
    Conexões: ${JSON.stringify(currentGraph?.edges || [])}
  `;

  const contents = messages.map((msg) => {
    const parts: any[] = [];
    if (msg.attachments && Array.isArray(msg.attachments)) {
      msg.attachments.forEach((att) => {
        if (att.type.startsWith("image/")) {
          const base64Data = att.content.split(",")[1] || att.content;
          parts.push({
            inlineData: {
              mimeType: att.type,
              data: base64Data,
            },
          });
        } else {
          parts.push({
            text: `[Conteúdo do Documento Anexo "${att.name}"]: ${att.text || att.content}`,
          });
        }
      });
    }
    parts.push({ text: msg.text || "" });
    return {
      role: msg.role === "user" ? "user" : "model",
      parts,
    };
  });

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents,
    config: {
      systemInstruction,
      tools,
    },
  });

  return {
    text: response.text || "",
    functionCalls: (response.functionCalls as any) || [],
  };
};

/**
 * Proxy function to send chat messages and current graph state to the Express backend,
 * with automatic fallback for standalone Tauri Desktop builds.
 */
export const sendChatMessage = async (
  messages: ChatMessage[],
  currentGraph: GraphState
): Promise<ChatResponse> => {
  try {
    const response = await fetch("/api/gemini/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messages,
        currentGraph,
      }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || "Erro ao se comunicar com o assistente Hélix.");
    }

    return response.json();
  } catch (err) {
    // If running in standalone Tauri Desktop build where Express is not running, fallback to direct SDK
    if (process.env.GEMINI_API_KEY || process.env.API_KEY) {
      return executeDirectDesktopGeminiChat(messages, currentGraph);
    }
    throw err;
  }
};

/**
 * Legacy/Standard direct text-to-graph generator proxy.
 */
export const generateGraphFromText = async (text: string): Promise<GraphState> => {
  const response = await fetch("/api/gemini/generate-graph", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text }),
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error || "Erro ao gerar o grafo.");
  }

  const rawData = await response.json();
  
  const nodes = (rawData.nodes || []).map((n: any) => ({
    ...n,
    x: n.x || Math.random() * 500,
    y: n.y || Math.random() * 500,
    type: Object.values(NodeType).includes(n.type) ? n.type : NodeType.GENERIC,
    details: n.details || []
  }));

  const edges = (rawData.edges || []).map((e: any, index: number) => ({
    id: e.id || `edge-gen-${index}-${Date.now()}`,
    source: e.source,
    target: e.target,
    label: e.label || "",
    color: e.color || "#94a3b8",
    direction: e.direction || "uni",
    style: e.style || "solid",
    details: e.details || []
  }));

  return { nodes, edges };
};
