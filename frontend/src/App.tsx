
import { useState, useRef, useEffect } from "react";
import type { KeyboardEvent } from "react";
import "./App.css";

type Message = {
  role: "user" | "assistant";
  content: string;
};

const API_URL =
    "https://patient-credit-c11dminigpt-api.panwargaurav24.workers.dev";

const MODEL_NAME = "MiniGPT V7.2";

function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Persistent visitor identity
  const [visitorId] = useState(() => {
    const key = "minigpt_visitor_id";
    let id = localStorage.getItem(key);

    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(key, id);
    }

    return id;
  });

  // Unique ID for each conversation
  const [conversationId, setConversationId] =
      useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages, loading]);

  const handleNewChat = () => {
    setMessages([]);
    setInput("");
    setError("");
    setConversationId(null);
  };

  const handleSend = async () => {
    const text = input.trim();

    if (!text || loading) return;

    const activeConversationId =
        conversationId || crypto.randomUUID();

    setConversationId(activeConversationId);

    const updatedMessages: Message[] = [
      ...messages,
      { role: "user", content: text },
    ];

    setMessages(updatedMessages);
    setInput("");
    setError("");
    setLoading(true);

    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          visitorId,
          conversationId: activeConversationId,
          messages: updatedMessages.slice(-12),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
            data?.error || `Server error: ${response.status}`
        );
      }

      // Support both Cloudflare response formats.
      const reply =
          data?.response ||
          data?.choices?.[0]?.message?.content;

      if (typeof reply !== "string" || !reply.trim()) {
        throw new Error("MiniGPT returned an empty response.");
      }

      setMessages((current) => [
        ...current,
        { role: "assistant", content: reply },
      ]);
    } catch (err) {
      setError(
          err instanceof Error
              ? err.message
              : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (
      event: KeyboardEvent<HTMLTextAreaElement>
  ) => {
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

          <button
              className="new-chat-button"
              onClick={handleNewChat}
          >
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
            <p className="section-label">CURRENT SESSION</p>

            {messages.length === 0 ? (
                <p className="history-empty">
                  No messages yet.
                </p>
            ) : (
                <p className="history-empty">
                  {messages.filter((m) => m.role === "user").length} messages
                </p>
            )}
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
              MiniGPT Online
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
                      Your personal AI assistant, ready to help.
                    </p>

                    <div className="model-panel">
                      <label>YOUR MODEL</label>

                      <div className="model-display">
                        {MODEL_NAME}
                      </div>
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
                        <p>
                          Discover how artificial intelligence works.
                        </p>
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
                        <p>
                          Get help with programming and debugging.
                        </p>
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
                        <p>
                          Turn your thoughts into something amazing.
                        </p>
                        <small>Generate ideas ↗</small>
                      </button>
                    </div>
                  </>
              ) : (
                  <div className="conversation">
                    <div className="conversation-heading">
                      <span>MODEL</span>
                      <strong>{MODEL_NAME}</strong>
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
                              {message.role === "user"
                                  ? "You"
                                  : "MiniGPT"}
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
                            <p className="typing">
                              Generating response...
                            </p>
                          </div>
                        </div>
                    )}

                    <div ref={messagesEndRef} />
                  </div>
              )}

              {error && (
                  <div className="error-message">{error}</div>
              )}

              <div className="chat-input-panel">
                {messages.length > 0 && (
                    <div className="active-model">
                      Using {MODEL_NAME}
                    </div>
                )}

                <div className="input-wrapper">
                <textarea
                    value={input}
                    onChange={(event) =>
                        setInput(event.target.value)
                    }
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

                <p className="privacy-notice">
                  Your conversations are stored and may be reviewed
                  by the MiniGPT administrator.
                </p>
              </div>

              {messages.length === 0 && (
                  <div className="coming-soon">
                    Selected model: <strong>{MODEL_NAME}</strong>
                  </div>
              )}
            </div>
          </section>
        </main>
      </div>
  );
}

export default App;
