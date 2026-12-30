
import { useState, useRef, useEffect } from "react";
import type { KeyboardEvent, MouseEvent } from "react";
import "./App.css";

type ModelType = "base" | "v7" | "v7_1" | "cloud-qwen";

type Message = {
  role: "user" | "assistant";
  content: string;
};

type Conversation = {
  id: number;
  title: string;
  model: ModelType;
  created_at: string;
  updated_at: string;
  messages?: Message[];
};

const API_URL = "http://127.0.0.1:8000";

const CLOUD_QWEN_URL =
    "https://patient-credit-c11dminigpt-api.panwargaurav24.workers.dev";

const modelNames: Record<ModelType, string> = {
  base: "Qwen 2.5 Base",
  v7: "MiniGPT V7",
  v7_1: "MiniGPT V7.1",
  "cloud-qwen": "Cloud Qwen 3.8-27B",
};

function App() {
  const [selectedModel, setSelectedModel] = useState<ModelType>("v7_1");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [conversationId, setConversationId] = useState<number | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadConversations();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  // Load all saved conversations.
  const loadConversations = async () => {
    try {
      setHistoryLoading(true);

      const response = await fetch(`${API_URL}/api/conversations`);

      if (!response.ok) {
        throw new Error("Unable to load conversation history.");
      }

      const data = await response.json();
      setConversations(data.conversations || []);
    } catch (err) {
      console.error("History loading error:", err);
    } finally {
      setHistoryLoading(false);
    }
  };

  // Start a new chat.
  const handleNewChat = () => {
    setConversationId(null);
    setMessages([]);
    setInput("");
    setError("");
    setSelectedModel("v7_1");
  };

  // Open an existing conversation.
  const handleOpenConversation = async (id: number) => {
    if (loading) return;

    try {
      setError("");

      const response = await fetch(
          `${API_URL}/api/conversations/${id}`
      );

      if (!response.ok) {
        throw new Error("Unable to open this conversation.");
      }

      const data: Conversation = await response.json();

      setConversationId(data.id);
      setSelectedModel(data.model);
      setMessages(data.messages || []);
      setInput("");
    } catch (err) {
      setError(
          err instanceof Error ? err.message : "Something went wrong."
      );
    }
  };

  // Delete a saved conversation.
  const handleDeleteConversation = async (
      event: MouseEvent<HTMLButtonElement>,
      id: number
  ) => {
    event.stopPropagation();

    if (loading) return;

    const confirmed = window.confirm(
        "Are you sure you want to delete this conversation?"
    );

    if (!confirmed) return;

    try {
      const response = await fetch(
          `${API_URL}/api/conversations/${id}`,
          { method: "DELETE" }
      );

      if (!response.ok) {
        throw new Error("Unable to delete conversation.");
      }

      if (conversationId === id) {
        handleNewChat();
      }

      await loadConversations();
    } catch (err) {
      setError(
          err instanceof Error ? err.message : "Something went wrong."
      );
    }
  };

  // Send a message to the selected model.
  const handleSend = async () => {
    const text = input.trim();

    if (!text || loading) return;

    const updatedMessages: Message[] = [
      ...messages,
      { role: "user", content: text },
    ];

    setMessages(updatedMessages);
    setInput("");
    setError("");
    setLoading(true);

    try {
      // Cloudflare Workers AI: Cloud Qwen 3.8-27B.
      if (selectedModel === "cloud-qwen") {
        const response = await fetch(CLOUD_QWEN_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messages: updatedMessages.slice(-12),
          }),
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => null);

          throw new Error(
              errorData?.error ||
              `Cloud Qwen server error: ${response.status}`
          );
        }

        const data = await response.json();

        const reply = data?.choices?.[0]?.message?.content;

        if (typeof reply !== "string" || !reply.trim()) {
          throw new Error("Cloud Qwen returned an empty response.");
        }

        setMessages((current) => [
          ...current,
          { role: "assistant", content: reply },
        ]);

        return;
      }

      // Existing MiniGPT FastAPI backend.
      const response = await fetch(`${API_URL}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: selectedModel,
          conversation_id: conversationId,
          messages: updatedMessages.slice(-12),
          max_new_tokens: 384,
          temperature: 0.7,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => null);

        throw new Error(
            errorData?.detail || `Server error: ${response.status}`
        );
      }

      const data: {
        reply: string;
        model: string;
        conversation_id: number;
      } = await response.json();

      setConversationId(data.conversation_id);

      setMessages((current) => [
        ...current,
        { role: "assistant", content: data.reply },
      ]);

      await loadConversations();
    } catch (err) {
      const errorMessage =
          err instanceof Error ? err.message : "Something went wrong.";

      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleSend();
    }
  };

  return (
      <div className="app">
        <aside className="sidebar">
          <div className="brand">
            <div className="brand-icon">M</div>
            <span>MiniGPT</span>
          </div>

          <button className="new-chat-button" onClick={handleNewChat}>
            + New Chat
          </button>

          <div className="sidebar-section">
            <p className="section-label">WORKSPACE</p>

            <div className="sidebar-item active">
              ◈ &nbsp; Chat
            </div>

            <div className="sidebar-item">
              ◷ &nbsp; History
            </div>

            <div className="sidebar-item">
              ⚙ &nbsp; Settings
            </div>
          </div>

          <div className="history-section">
            <p className="section-label">RECENT CONVERSATIONS</p>

            {historyLoading && (
                <p className="history-empty">Loading history...</p>
            )}

            {!historyLoading && conversations.length === 0 && (
                <p className="history-empty">No conversations yet.</p>
            )}

            {conversations.map((conversation) => (
                <div
                    className={`history-item ${
                        conversationId === conversation.id ? "selected" : ""
                    }`}
                    key={conversation.id}
                    onClick={() => handleOpenConversation(conversation.id)}
                    title={conversation.title}
                >
              <span className="history-title">
                {conversation.title}
              </span>

                  <button
                      className="delete-chat-button"
                      onClick={(event) =>
                          handleDeleteConversation(event, conversation.id)
                      }
                      title="Delete conversation"
                      aria-label="Delete conversation"
                  >
                    ×
                  </button>
                </div>
            ))}
          </div>

          <div className="sidebar-footer">
            <div className="user-avatar">U</div>
            <div>
              <strong>MiniGPT User</strong>
              <small>Personal Workspace</small>
            </div>
          </div>
        </aside>

        <main className="main-content">
          <header className="topbar">
            <div>
              <span className="breadcrumb">Workspace /</span>
              <strong> Chat</strong>
            </div>

            <div className="status">
              <span className="status-dot"></span>
              Local AI Environment
            </div>
          </header>

          <section className="chat-container">
            <div className="welcome-content">
              {messages.length === 0 ? (
                  <>
                    <div className="welcome-icon">✦</div>

                    <p className="eyebrow">
                      YOUR PERSONAL AI ASSISTANT
                    </p>

                    <h1>Meet MiniGPT.</h1>

                    <p className="welcome-description">
                      A personal AI assistant powered by your own fine-tuned
                      language models. Choose a model and start exploring.
                    </p>

                    <div className="model-panel">
                      <label htmlFor="model-select">
                        SELECT YOUR MODEL
                      </label>

                      <select
                          id="model-select"
                          value={selectedModel}
                          onChange={(event) =>
                              setSelectedModel(event.target.value as ModelType)
                          }
                          disabled={loading}
                      >
                        <option value="base">Qwen 2.5 Base</option>
                        <option value="v7">MiniGPT V7</option>
                        <option value="v7_1">MiniGPT V7.1</option>
                        <option value="cloud-qwen">
                          Cloud Qwen 3.8-27B
                        </option>
                      </select>

                      <small>
                        Switch between the original model and your fine-tuned
                        versions, or use Cloud Qwen.
                      </small>
                    </div>

                    <div className="suggestion-grid">
                      <button
                          className="suggestion-card"
                          onClick={() =>
                              setInput(
                                  "Explain artificial intelligence in simple words."
                              )
                          }
                      >
                        <span>✦</span>
                        <strong>Explore AI</strong>
                        <p>Discover how artificial intelligence works.</p>
                        <small>Explore topic ↗</small>
                      </button>

                      <button
                          className="suggestion-card"
                          onClick={() =>
                              setInput(
                                  "Write a Python program to check whether a number is prime. Explain the code."
                              )
                          }
                      >
                        <span>⌘</span>
                        <strong>Code Assistant</strong>
                        <p>Get help with programming and debugging.</p>
                        <small>Start coding ↗</small>
                      </button>

                      <button
                          className="suggestion-card"
                          onClick={() =>
                              setInput(
                                  "Give me five creative startup ideas using AI."
                              )
                          }
                      >
                        <span>✧</span>
                        <strong>Creative Ideas</strong>
                        <p>Turn your thoughts into something amazing.</p>
                        <small>Generate ideas ↗</small>
                      </button>
                    </div>
                  </>
              ) : (
                  <div className="conversation">
                    <div className="conversation-heading">
                      <span>MODEL</span>
                      <strong>{modelNames[selectedModel]}</strong>
                    </div>

                    {messages.map((message, index) => (
                        <div
                            className={`message-row ${message.role}`}
                            key={index}
                        >
                          <div className="message-avatar">
                            {message.role === "user" ? "U" : "M"}
                          </div>

                          <div className="message-content">
                            <strong>
                              {message.role === "user" ? "You" : "MiniGPT"}
                            </strong>
                            <p>{message.content}</p>
                          </div>
                        </div>
                    ))}

                    {loading && (
                        <div className="message-row assistant">
                          <div className="message-avatar">M</div>

                          <div className="message-content">
                            <strong>MiniGPT</strong>
                            <p className="typing">Generating response...</p>
                          </div>
                        </div>
                    )}

                    <div ref={messagesEndRef} />
                  </div>
              )}

              {error && (
                  <div className="error-message">
                    {error}
                  </div>
              )}

              <div className="chat-input-panel">
                {messages.length > 0 && (
                    <div className="active-model">
                      Using {modelNames[selectedModel]}

                      <select
                          value={selectedModel}
                          onChange={(event) =>
                              setSelectedModel(event.target.value as ModelType)
                          }
                          disabled={loading}
                          aria-label="Select AI model"
                      >
                        <option value="base">Qwen Base</option>
                        <option value="v7">MiniGPT V7</option>
                        <option value="v7_1">MiniGPT V7.1</option>
                        <option value="cloud-qwen">
                          Cloud Qwen 3.8-27B
                        </option>
                      </select>
                    </div>
                )}

                <div className="input-wrapper">
                <textarea
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Message MiniGPT..."
                    rows={2}
                    disabled={loading}
                />

                  <button
                      className="send-button"
                      onClick={handleSend}
                      disabled={!input.trim() || loading}
                  >
                    {loading ? "..." : "↑"}
                  </button>
                </div>

                <p className="input-hint">
                  Press Enter to send · Shift + Enter for a new line
                </p>
              </div>

              {messages.length === 0 && (
                  <div className="coming-soon">
                    Selected model:{" "}
                    <strong>{modelNames[selectedModel]}</strong>
                  </div>
              )}
            </div>
          </section>
        </main>
      </div>
  );
}

export default App;
