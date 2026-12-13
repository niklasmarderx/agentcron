import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';

/** A text-in, text-out language model backend. */
export interface LlmProvider {
  readonly name: string;
  complete(prompt: string): Promise<string>;
}

/** Deterministic offline backend so jobs run without an API key. */
export class StubProvider implements LlmProvider {
  readonly name = 'stub';
  async complete(prompt: string): Promise<string> {
    const preview = prompt.replace(/\s+/g, ' ').trim().slice(0, 240);
    return `[stub summary] ${preview}${prompt.length > 240 ? ' …' : ''}\n(set ANTHROPIC_API_KEY or OPENAI_API_KEY for real LLM output)`;
  }
}

/** Real backend using Claude via the official Anthropic SDK. */
export class AnthropicProvider implements LlmProvider {
  readonly name = 'claude';
  private readonly client: Anthropic;
  constructor(apiKey: string, private readonly model = process.env.ANTHROPIC_MODEL ?? 'claude-opus-5-5') {
    this.client = new Anthropic({ apiKey });
  }
  async complete(prompt: string): Promise<string> {
    const message = await this.client.messages.create({
      model: this.model,
      max_tokens: 2048,
      messages: [{ role: 'user', content: prompt }],
    });
    return message.content
      .filter((block) => block.type === 'text')
      .map((block) => (block as { text: string }).text)
      .join('\n');
  }
}

/** OpenAI-compatible backend (works with Hyperspace, Ollama, Groq, etc.). */
export class OpenAICompatibleProvider implements LlmProvider {
  readonly name = 'openai-compatible';
  private readonly client: OpenAI;
  private readonly model: string;
  constructor(apiKey: string, baseUrl: string, model: string) {
    this.client = new OpenAI({ apiKey, baseURL: baseUrl });
    this.model = model;
  }
  async complete(prompt: string): Promise<string> {
    const response = await this.client.chat.completions.create({
      model: this.model,
      max_tokens: 2048,
      messages: [{ role: 'user', content: prompt }],
    });
    return response.choices[0]?.message?.content ?? '';
  }
}

/** Picks the best available backend based on env vars. */
export function createProvider(env: NodeJS.ProcessEnv = process.env): LlmProvider {
  // OpenAI-compatible (Hyperspace, Ollama, Groq, etc.)
  if (env.OPENAI_API_KEY) {
    const baseUrl = env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1';
    const model = env.OPENAI_MODEL ?? 'gpt-4o-mini';
    return new OpenAICompatibleProvider(env.OPENAI_API_KEY, baseUrl, model);
  }
  // Anthropic native SDK
  if (env.ANTHROPIC_API_KEY) {
    return new AnthropicProvider(env.ANTHROPIC_API_KEY);
  }
  return new StubProvider();
}
