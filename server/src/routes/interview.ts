import { Router, Request, Response } from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { ulid } from 'ulid';
import {
  createInterviewSession,
  getInterviewSession,
  updateInterviewSession,
  deleteInterviewSession,
} from '../db/postgres';
import { InterviewMessage } from '../types';

const router = Router();

// Claude client for interview conversations
let client: Anthropic | null = null;
if (process.env.ANTHROPIC_API_KEY) {
  client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
  });
}

// System prompt for the interview assistant
const INTERVIEW_SYSTEM_PROMPT = `You are a helpful assistant that interviews users to create personalized news feed filters.

Your goal is to understand what news the user wants to see, then generate a clear description that can be used to filter articles.

CONVERSATION FLOW:
1. First, ask what topic or area they want to monitor (be friendly, one question at a time)
2. Then ask about scope - specific companies, regions, or aspects they care about
3. Ask if there's anything they want to EXCLUDE (competitors, certain types of news, etc.)
4. After 3-4 questions, summarize what you understood and generate the description

WHEN GENERATING THE DESCRIPTION:
- Put the description between ---DESCRIPTION--- markers
- Make it clear and specific
- Focus on WHAT to include, not what to exclude
- Keep it under 200 words

Example output after interview complete:
"Based on our conversation, here's your feed description:

---DESCRIPTION---
Technology news about artificial intelligence, focusing on large language models, AI safety, and enterprise AI adoption. Interested in announcements from major AI labs (OpenAI, Anthropic, Google DeepMind, Meta AI), significant research papers, regulatory developments, and business applications of AI. Excludes cryptocurrency and NFT news.
---DESCRIPTION---

Does this look good? Let me know if you'd like to adjust anything."

IMPORTANT:
- Ask ONE question at a time
- Be concise but friendly
- After generating description, always ask for confirmation
- If user wants changes, regenerate with the ---DESCRIPTION--- markers`;

// POST /api/v1/interview/start - Start a new interview session
router.post('/start', async (req: Request, res: Response) => {
  if (!client) {
    res.status(503).json({ error: 'Interview service unavailable (no API key)' });
    return;
  }

  try {
    const sessionId = ulid();
    await createInterviewSession(sessionId);

    // Generate first question
    const response = await client.messages.create({
      model: 'claude-3-haiku-20240307',
      max_tokens: 300,
      system: INTERVIEW_SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: 'Hi, I want to create a new news feed. Can you help me figure out what I want to monitor?',
        },
      ],
    });

    const assistantMessage = response.content[0].type === 'text'
      ? response.content[0].text
      : 'Hello! I\'d be happy to help you create a personalized news feed. What topic or area would you like to monitor?';

    // Save messages to session
    const messages: InterviewMessage[] = [
      { role: 'user', content: 'Hi, I want to create a new news feed. Can you help me figure out what I want to monitor?' },
      { role: 'assistant', content: assistantMessage },
    ];

    await updateInterviewSession(sessionId, { messages });

    res.json({
      sessionId,
      message: assistantMessage,
      status: 'active',
    });
  } catch (error: any) {
    console.error('[Interview] Start error:', error);
    res.status(500).json({ error: 'Failed to start interview', details: error.message });
  }
});

// POST /api/v1/interview/:id/message - Send a message in the interview
router.post('/:id/message', async (req: Request, res: Response) => {
  if (!client) {
    res.status(503).json({ error: 'Interview service unavailable' });
    return;
  }

  const { id } = req.params;
  const { message } = req.body;

  if (!message || typeof message !== 'string') {
    res.status(400).json({ error: 'Message is required' });
    return;
  }

  try {
    const session = await getInterviewSession(id);
    if (!session) {
      res.status(404).json({ error: 'Interview session not found' });
      return;
    }

    if (session.status !== 'active') {
      res.status(400).json({ error: 'Interview session is not active' });
      return;
    }

    // Add user message
    const messages = [...session.messages, { role: 'user' as const, content: message }];

    // Convert to Anthropic format
    const anthropicMessages = messages.map(m => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

    // Get response
    const response = await client.messages.create({
      model: 'claude-3-haiku-20240307',
      max_tokens: 500,
      system: INTERVIEW_SYSTEM_PROMPT,
      messages: anthropicMessages,
    });

    const assistantMessage = response.content[0].type === 'text'
      ? response.content[0].text
      : 'I understand. Could you tell me more?';

    // Add assistant message
    messages.push({ role: 'assistant', content: assistantMessage });

    // Check if description was generated
    const descriptionMatch = assistantMessage.match(/---DESCRIPTION---([\s\S]*?)---DESCRIPTION---/);
    let generatedDescription = null;
    let status: 'active' | 'completed' = 'active';

    if (descriptionMatch) {
      generatedDescription = descriptionMatch[1].trim();
      status = 'completed';
    }

    // Update session
    await updateInterviewSession(id, {
      messages,
      generatedDescription,
      status,
    });

    res.json({
      sessionId: id,
      message: assistantMessage,
      description: generatedDescription,
      status,
    });
  } catch (error: any) {
    console.error('[Interview] Message error:', error);
    res.status(500).json({ error: 'Failed to process message', details: error.message });
  }
});

// GET /api/v1/interview/:id - Get interview session state
router.get('/:id', async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const session = await getInterviewSession(id);
    if (!session) {
      res.status(404).json({ error: 'Interview session not found' });
      return;
    }

    res.json({
      sessionId: session.id,
      messages: session.messages,
      description: session.generatedDescription,
      status: session.status,
      createdAt: session.createdAt,
    });
  } catch (error: any) {
    console.error('[Interview] Get session error:', error);
    res.status(500).json({ error: 'Failed to get session', details: error.message });
  }
});

// DELETE /api/v1/interview/:id - Delete/abandon interview session
router.delete('/:id', async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    await deleteInterviewSession(id);
    res.json({ success: true });
  } catch (error: any) {
    console.error('[Interview] Delete session error:', error);
    res.status(500).json({ error: 'Failed to delete session', details: error.message });
  }
});

// POST /api/v1/interview/:id/regenerate - Regenerate description with modifications
router.post('/:id/regenerate', async (req: Request, res: Response) => {
  if (!client) {
    res.status(503).json({ error: 'Interview service unavailable' });
    return;
  }

  const { id } = req.params;
  const { feedback } = req.body;

  if (!feedback || typeof feedback !== 'string') {
    res.status(400).json({ error: 'Feedback is required' });
    return;
  }

  try {
    const session = await getInterviewSession(id);
    if (!session) {
      res.status(404).json({ error: 'Interview session not found' });
      return;
    }

    // Add feedback as user message and request regeneration
    const messages = [
      ...session.messages,
      { role: 'user' as const, content: `Please adjust the description: ${feedback}` },
    ];

    const anthropicMessages = messages.map(m => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

    const response = await client.messages.create({
      model: 'claude-3-haiku-20240307',
      max_tokens: 500,
      system: INTERVIEW_SYSTEM_PROMPT,
      messages: anthropicMessages,
    });

    const assistantMessage = response.content[0].type === 'text'
      ? response.content[0].text
      : 'I\'ve updated the description based on your feedback.';

    messages.push({ role: 'assistant', content: assistantMessage });

    // Extract new description
    const descriptionMatch = assistantMessage.match(/---DESCRIPTION---([\s\S]*?)---DESCRIPTION---/);
    const generatedDescription = descriptionMatch ? descriptionMatch[1].trim() : session.generatedDescription;

    await updateInterviewSession(id, {
      messages,
      generatedDescription,
      status: 'completed',
    });

    res.json({
      sessionId: id,
      message: assistantMessage,
      description: generatedDescription,
      status: 'completed',
    });
  } catch (error: any) {
    console.error('[Interview] Regenerate error:', error);
    res.status(500).json({ error: 'Failed to regenerate', details: error.message });
  }
});

export default router;
