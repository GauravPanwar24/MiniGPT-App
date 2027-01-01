import { useState, useRef, useEffect } from "react";
import type { KeyboardEvent } from "react";
import "./App.css";

type Message = {
    role: "user" | "assistant";
    content: string;
};

type Conversation = {
    conversation_id: string;
    visitor_id: string;
    title: string;
    created_at: string;
    updated_at: string;
    message_count: number;
};

type AdminMessage = {
    message_id: number;
    role: "user" | "assistant";
    content: string;
    created_at: string;
};

type SpeechRecognitionAlternativeLike = { transcript: string };
type SpeechRecognitionResultLike = ArrayLike<SpeechRecognitionAlternativeLike> & { isFinal: boolean };
type SpeechRecognitionEventLike = { results: ArrayLike<SpeechRecognitionResultLike> };
type SpeechRecognitionLike = {
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    onresult: ((event: SpeechRecognitionEventLike) => void) | null;
    onerror: ((event: { error: string }) => void) | null;
    onend: (() => void) | null;
    start: () => void;
    stop: () => void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

const API_URL =
    "https://patient-credit-c11dminigpt-api.panwargaurav24.workers.dev";

const MODEL_NAME = "MiniGPT V7.2";

// ---------------- ADMIN DASHBOARD ----------------

function AdminDashboard() {
    const [token, setToken] = useState<string | null>(() =>
        sessionStorage.getItem("minigpt_admin_token")
    );

    const [password, setPassword] = useState("");
    const [loginLoading, setLoginLoading] = useState(false);
    const [loginError, setLoginError] = useState("");
    const [dashboardError, setDashboardError] = useState("");

    const [stats, setStats] = useState({
        visitors: 0,
        conversations: 0,
        messages: 0,
    });

    const [conversations, setConversations] = useState<Conversation[]>([]);
    const [selectedConversation, setSelectedConversation] =
        useState<Conversation | null>(null);
    const [conversationMessages, setConversationMessages] =
        useState<AdminMessage[]>([]);

    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(false);

    const logout = () => {
        sessionStorage.removeItem("minigpt_admin_token");
        setToken(null);
        setPassword("");
        setConversations([]);
        setSelectedConversation(null);
        setConversationMessages([]);
        setDashboardError("");
    };

    const adminFetch = async (path: string, method = "GET") => {
        if (!token) {
            throw new Error("Please log in again.");
        }

        const response = await fetch(`${API_URL}${path}`, {
            method,
            headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
            },
        });

        const data = await response.json();

        if (response.status === 401) {
            logout();
            throw new Error("Your admin session expired. Please log in again.");
        }

        if (!response.ok) {
            throw new Error(data?.error || "Request failed.");
        }

        return data;
    };

    const handleLogin = async (event: React.FormEvent) => {
        event.preventDefault();

        if (!password.trim() || loginLoading) return;

        setLoginLoading(true);
        setLoginError("");

        try {
            const response = await fetch(`${API_URL}/admin/login`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ password }),
            });

            const data = await response.json();

            if (!response.ok || !data.token) {
                throw new Error(data?.error || "Invalid admin password.");
            }

            sessionStorage.setItem("minigpt_admin_token", data.token);
            setToken(data.token);
            setPassword("");
        } catch (err) {
            setLoginError(
                err instanceof Error ? err.message : "Login failed."
            );
        } finally {
            setLoginLoading(false);
        }
    };

    const loadDashboard = async () => {
        setLoading(true);
        setDashboardError("");

        try {
            const [statsData, conversationData] = await Promise.all([
                adminFetch("/admin/stats"),
                adminFetch("/admin/conversations"),
            ]);

            setStats({
                visitors: Number(statsData.visitors || 0),
                conversations: Number(statsData.conversations || 0),
                messages: Number(statsData.messages || 0),
            });

            setConversations(conversationData.conversations || []);
        } catch (err) {
            setDashboardError(
                err instanceof Error ? err.message : "Unable to load dashboard."
            );
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (token) {
            loadDashboard();
        }
        // Load dashboard when the admin token changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token]);

    const openConversation = async (conversation: Conversation) => {
        setSelectedConversation(conversation);
        setConversationMessages([]);
        setDashboardError("");

        try {
            const data = await adminFetch(
                `/admin/conversations/${encodeURIComponent(
                    conversation.conversation_id
                )}`
            );

            setConversationMessages(data.messages || []);
            setSelectedConversation(data.conversation || conversation);
        } catch (err) {
            setDashboardError(
                err instanceof Error ? err.message : "Unable to load conversation."
            );
        }
    };

    const deleteConversation = async (id: string) => {
        if (!window.confirm("Delete this conversation permanently?")) return;

        try {
            await adminFetch(
                `/admin/conversations/${encodeURIComponent(id)}`,
                "DELETE"
            );

            setSelectedConversation(null);
            setConversationMessages([]);
            await loadDashboard();
        } catch (err) {
            setDashboardError(
                err instanceof Error ? err.message : "Unable to delete conversation."
            );
        }
    };

    const filteredConversations = conversations.filter((conversation) => {
        const query = search.toLowerCase();

        return (
            conversation.title?.toLowerCase().includes(query) ||
            conversation.visitor_id?.toLowerCase().includes(query) ||
            conversation.conversation_id?.toLowerCase().includes(query)
        );
    });

    const formatDate = (date: string) => {
        if (!date) return "—";

        const parsed = new Date(
            date.includes("T") ? date : date.replace(" ", "T") + "Z"
        );

        return Number.isNaN(parsed.getTime())
            ? date
            : parsed.toLocaleString();
    };

    const panelStyle: React.CSSProperties = {
        background: "#151923",
        border: "1px solid #292f3d",
        borderRadius: "12px",
        padding: "20px",
    };

    const buttonStyle: React.CSSProperties = {
        background: "#8b5cf6",
        color: "white",
        border: "none",
        borderRadius: "8px",
        padding: "10px 16px",
        cursor: "pointer",
        fontWeight: 600,
    };

    // ---------------- LOGIN SCREEN ----------------

    if (!token) {
        return (
            <div
                style={{
                    minHeight: "100vh",
                    background: "#0d111b",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "20px",
                    color: "#f3f4f6",
                    fontFamily: "Arial, sans-serif",
                }}
            >
                <form
                    onSubmit={handleLogin}
                    style={{
                        ...panelStyle,
                        width: "100%",
                        maxWidth: "390px",
                        padding: "35px",
                    }}
                >
                    <div style={{ textAlign: "center", marginBottom: "28px" }}>
                        <div
                            style={{
                                width: "54px",
                                height: "54px",
                                margin: "0 auto 15px",
                                borderRadius: "15px",
                                background: "#8b5cf6",
                                display: "grid",
                                placeItems: "center",
                                fontSize: "26px",
                                fontWeight: 800,
                            }}
                        >
                            M
                        </div>

                        <h1 style={{ margin: 0, fontSize: "25px" }}>MiniGPT Admin</h1>

                        <p style={{ color: "#9299aa", fontSize: "14px" }}>
                            Sign in to manage your MiniGPT platform.
                        </p>
                    </div>

                    <label
                        style={{
                            display: "block",
                            marginBottom: "9px",
                            fontSize: "13px",
                            color: "#c5cad5",
                        }}
                    >
                        Admin Password
                    </label>

                    <input
                        type="password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder="Enter admin password"
                        autoComplete="current-password"
                        style={{
                            width: "100%",
                            boxSizing: "border-box",
                            padding: "13px",
                            borderRadius: "8px",
                            border: "1px solid #343b4b",
                            background: "#0d111b",
                            color: "white",
                            outline: "none",
                            marginBottom: "16px",
                        }}
                    />

                    {loginError && (
                        <p style={{ color: "#fb7185", fontSize: "13px" }}>
                            {loginError}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={!password.trim() || loginLoading}
                        style={{
                            ...buttonStyle,
                            width: "100%",
                            opacity: !password.trim() || loginLoading ? 0.6 : 1,
                        }}
                    >
                        {loginLoading ? "Signing in..." : "Sign In"}
                    </button>

                    <p
                        style={{
                            color: "#737b8d",
                            textAlign: "center",
                            fontSize: "12px",
                            marginTop: "22px",
                        }}
                    >
                        MiniGPT · Secure Administration
                    </p>
                </form>
            </div>
        );
    }

    // ---------------- ADMIN DASHBOARD ----------------

    return (
        <div
            style={{
                minHeight: "100vh",
                background: "#0d111b",
                color: "#f3f4f6",
                padding: "25px",
                fontFamily: "Arial, sans-serif",
                boxSizing: "border-box",
            }}
        >
            <header
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "15px",
                    marginBottom: "30px",
                }}
            >
                <div>
                    <h1 style={{ margin: 0, fontSize: "26px" }}>
                        MiniGPT Administration
                    </h1>
                    <p style={{ color: "#9299aa", marginBottom: 0 }}>
                        Manage visitors and conversations
                    </p>
                </div>

                <div style={{ display: "flex", gap: "10px" }}>
                    <button onClick={loadDashboard} style={buttonStyle}>
                        Refresh
                    </button>

                    <button
                        onClick={logout}
                        style={{
                            ...buttonStyle,
                            background: "#292f3d",
                        }}
                    >
                        Logout
                    </button>
                </div>
            </header>

            {dashboardError && (
                <div
                    style={{
                        ...panelStyle,
                        color: "#fb7185",
                        marginBottom: "20px",
                    }}
                >
                    {dashboardError}
                </div>
            )}

            {/* Statistics */}

            <div
                style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                    gap: "16px",
                    marginBottom: "25px",
                }}
            >
                {[
                    { label: "Total Visitors", value: stats.visitors, icon: "👥" },
                    {
                        label: "Conversations",
                        value: stats.conversations,
                        icon: "💬",
                    },
                    { label: "Total Messages", value: stats.messages, icon: "✉️" },
                ].map((item) => (
                    <div key={item.label} style={panelStyle}>
                        <div style={{ color: "#9299aa", fontSize: "14px" }}>
                            {item.icon} {item.label}
                        </div>

                        <div
                            style={{
                                fontSize: "30px",
                                fontWeight: 700,
                                marginTop: "12px",
                            }}
                        >
                            {item.value.toLocaleString()}
                        </div>
                    </div>
                ))}
            </div>

            {/* Conversations */}

            <div style={panelStyle}>
                <div
                    style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: "15px",
                        marginBottom: "20px",
                    }}
                >
                    <div>
                        <h2 style={{ margin: 0, fontSize: "19px" }}>
                            Conversations
                        </h2>
                        <p style={{ color: "#9299aa", fontSize: "13px" }}>
                            View and manage stored chat records.
                        </p>
                    </div>

                    <input
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Search conversations..."
                        style={{
                            padding: "11px",
                            background: "#0d111b",
                            color: "white",
                            border: "1px solid #343b4b",
                            borderRadius: "8px",
                            minWidth: "220px",
                        }}
                    />
                </div>

                {loading ? (
                    <p style={{ color: "#9299aa" }}>Loading conversations...</p>
                ) : filteredConversations.length === 0 ? (
                    <p style={{ color: "#9299aa" }}>No conversations found.</p>
                ) : (
                    <div style={{ overflowX: "auto" }}>
                        <table
                            style={{
                                width: "100%",
                                borderCollapse: "collapse",
                                fontSize: "13px",
                                minWidth: "650px",
                            }}
                        >
                            <thead>
                            <tr style={{ color: "#9299aa", textAlign: "left" }}>
                                {[
                                    "Conversation",
                                    "Visitor ID",
                                    "Messages",
                                    "Last Updated",
                                    "Action",
                                ].map((heading) => (
                                    <th
                                        key={heading}
                                        style={{
                                            padding: "13px 10px",
                                            borderBottom: "1px solid #343b4b",
                                        }}
                                    >
                                        {heading}
                                    </th>
                                ))}
                            </tr>
                            </thead>

                            <tbody>
                            {filteredConversations.map((conversation) => (
                                <tr key={conversation.conversation_id}>
                                    <td
                                        style={{
                                            padding: "14px 10px",
                                            borderBottom: "1px solid #292f3d",
                                        }}
                                    >
                                        <strong>
                                            {conversation.title || "New Chat"}
                                        </strong>
                                    </td>

                                    <td
                                        style={{
                                            padding: "14px 10px",
                                            borderBottom: "1px solid #292f3d",
                                            color: "#9299aa",
                                        }}
                                    >
                                        {conversation.visitor_id?.slice(0, 12)}...
                                    </td>

                                    <td
                                        style={{
                                            padding: "14px 10px",
                                            borderBottom: "1px solid #292f3d",
                                        }}
                                    >
                                        {conversation.message_count}
                                    </td>

                                    <td
                                        style={{
                                            padding: "14px 10px",
                                            borderBottom: "1px solid #292f3d",
                                            color: "#9299aa",
                                        }}
                                    >
                                        {formatDate(conversation.updated_at)}
                                    </td>

                                    <td
                                        style={{
                                            padding: "14px 10px",
                                            borderBottom: "1px solid #292f3d",
                                        }}
                                    >
                                        <button
                                            onClick={() => openConversation(conversation)}
                                            style={{
                                                ...buttonStyle,
                                                padding: "7px 11px",
                                                marginRight: "7px",
                                            }}
                                        >
                                            View
                                        </button>

                                        <button
                                            onClick={() =>
                                                deleteConversation(conversation.conversation_id)
                                            }
                                            style={{
                                                ...buttonStyle,
                                                background: "#9f3549",
                                                padding: "7px 11px",
                                            }}
                                        >
                                            Delete
                                        </button>
                                    </td>
                                </tr>
                            ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Conversation Detail */}

            {selectedConversation && (
                <div
                    style={{
                        ...panelStyle,
                        marginTop: "25px",
                    }}
                >
                    <div
                        style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            flexWrap: "wrap",
                            gap: "10px",
                        }}
                    >
                        <div>
                            <h2 style={{ margin: 0 }}>Conversation Details</h2>
                            <p
                                style={{
                                    color: "#9299aa",
                                    fontSize: "12px",
                                    wordBreak: "break-all",
                                }}
                            >
                                ID: {selectedConversation.conversation_id}
                            </p>
                        </div>

                        <button
                            onClick={() => {
                                setSelectedConversation(null);
                                setConversationMessages([]);
                            }}
                            style={{
                                ...buttonStyle,
                                background: "#292f3d",
                            }}
                        >
                            Close
                        </button>
                    </div>

                    <div
                        style={{
                            marginTop: "20px",
                            display: "flex",
                            flexDirection: "column",
                            gap: "12px",
                        }}
                    >
                        {conversationMessages.length === 0 ? (
                            <p style={{ color: "#9299aa" }}>
                                No messages found in this conversation.
                            </p>
                        ) : (
                            conversationMessages.map((message) => (
                                <div
                                    key={message.message_id}
                                    style={{
                                        background:
                                            message.role === "user" ? "#202b40" : "#202c28",
                                        border: "1px solid #343b4b",
                                        borderRadius: "10px",
                                        padding: "15px",
                                    }}
                                >
                                    <div
                                        style={{
                                            display: "flex",
                                            justifyContent: "space-between",
                                            gap: "10px",
                                            flexWrap: "wrap",
                                            marginBottom: "9px",
                                        }}
                                    >
                                        <strong
                                            style={{
                                                color:
                                                    message.role === "user" ? "#93c5fd" : "#86efac",
                                            }}
                                        >
                                            {message.role === "user" ? "Visitor" : "MiniGPT"}
                                        </strong>

                                        <small style={{ color: "#9299aa" }}>
                                            {formatDate(message.created_at)}
                                        </small>
                                    </div>

                                    <p
                                        style={{
                                            margin: 0,
                                            lineHeight: 1.6,
                                            whiteSpace: "pre-wrap",
                                            overflowWrap: "anywhere",
                                        }}
                                    >
                                        {message.content}
                                    </p>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            )}

            <footer
                style={{
                    textAlign: "center",
                    color: "#626b7d",
                    fontSize: "12px",
                    marginTop: "30px",
                }}
            >
                MiniGPT Admin Dashboard · Secure Session
            </footer>
        </div>
    );
}

// ---------------- STACY EXPERIENCE ----------------

type GameView = "arcade" | "chat";
type GameName = "tic-tac-toe" | "quiz" | "memory";

const QUIZ_QUESTIONS = [
    { q: "Which language runs natively in a web browser?", options: ["Python", "JavaScript", "Java", "C++"], answer: 1 },
    { q: "What does CPU stand for?", options: ["Central Processing Unit", "Computer Personal Utility", "Core Program Unit", "Central Power User"], answer: 0 },
    { q: "Which one is a version control system?", options: ["Docker", "Git", "Figma", "Vite"], answer: 1 },
    { q: "What does API commonly stand for?", options: ["Application Programming Interface", "Applied Program Internet", "Automated Process Input", "Application Package Installer"], answer: 0 },
    { q: "Which data format is commonly used by REST APIs?", options: ["MP3", "PSD", "JSON", "EXE"], answer: 2 },
];

const MEMORY_SYMBOLS = ["🚀", "🪐", "⚡", "👾", "💎", "🧠", "🌙", "🎮"];

function StacyOrb({ compact = false }: { compact?: boolean }) {
    return <div className={`stacy-orb${compact ? " compact" : ""}`} aria-label="Stacy AI core"><span> S </span></div>;
}

function ChatApp() {
    const [messages, setMessages] = useState<Message[]>([]);
    const [input, setInput] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [view, setView] = useState<GameView>("chat");
    const [game, setGame] = useState<GameName | null>(null);
    const [xp, setXp] = useState(() => Number(localStorage.getItem("stacy_xp") || 0));
    const [tic, setTic] = useState<Array<"X" | "O" | null>>(Array(9).fill(null));
    const [quizIndex, setQuizIndex] = useState(0);
    const [quizScore, setQuizScore] = useState(0);
    const [quizDone, setQuizDone] = useState(false);
    const [memoryCards, setMemoryCards] = useState(() => [...MEMORY_SYMBOLS, ...MEMORY_SYMBOLS].map((symbol, i) => ({ id: i, symbol })).sort(() => Math.random() - 0.5));
    const [flipped, setFlipped] = useState<number[]>([]);
    const [matched, setMatched] = useState<number[]>([]);
    const [memoryMoves, setMemoryMoves] = useState(0);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const [voiceMode, setVoiceMode] = useState(false);
    const [voiceStatus, setVoiceStatus] = useState("Voice mode is off");
    const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
    const voiceModeRef = useRef(false);
    const voiceBusyRef = useRef(false);
    const restartTimerRef = useRef<number | null>(null);
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const audioUrlRef = useRef<string | null>(null);

    const [visitorId] = useState(() => {
        const key = "minigpt_visitor_id";
        let id = localStorage.getItem(key);
        if (!id) { id = crypto.randomUUID(); localStorage.setItem(key, id); }
        return id;
    });
    const [conversationId, setConversationId] = useState<string | null>(null);

    useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, loading]);
    useEffect(() => { localStorage.setItem("stacy_xp", String(xp)); }, [xp]);

    const awardXp = (amount: number) => setXp((current) => current + amount);
    const handleNewChat = () => { setMessages([]); setInput(""); setError(""); setConversationId(null); setView("chat"); };

    const startRecognition = () => {
        if (!voiceModeRef.current || voiceBusyRef.current || !recognitionRef.current) return;
        try {
            recognitionRef.current.start();
            setVoiceStatus("Listening — speak to Stacy");
        } catch {
            // The browser can throw if recognition is already starting.
        }
    };


    const handleSend = async (spokenText?: string) => {
        const text = (spokenText ?? input).trim();
        if (!text || loading) return;

        const activeConversationId = conversationId || crypto.randomUUID();
        setConversationId(activeConversationId);

        const updatedMessages: Message[] = [
            ...messages,
            { role: "user", content: text }
        ];

        setMessages(updatedMessages);
        setInput("");
        setError("");
        setLoading(true);

        if (voiceModeRef.current) {
            voiceBusyRef.current = true;
            setVoiceStatus("Stacy is thinking and preparing her voice…");
        }

        let reply = "";
        let assistantMessageAdded = false;

        // Audio chunks are synthesized as soon as sentences become available.
        const audioQueue: Array<{
            text: string;
            audio: Promise<Blob>;
        }> = [];

        let queueFinished = false;
        const wakePlayerRef = { current: null as (() => void) | null };

        const fetchAudio = async (chunk: string): Promise<Blob> => {
            console.log("[STACY] TTS request started:", performance.now());
            const response = await fetch(`${API_URL}/api/tts`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text: chunk }),

            });

            if (!response.ok) {
                throw new Error(`TTS failed: ${response.status}`);
            }

            return response.blob();
        };

        const browserVoice = (chunk: string): Promise<void> => {
            return new Promise((resolve) => {
                if (!voiceModeRef.current || !("speechSynthesis" in window)) {
                    resolve();
                    return;
                }

                const utterance = new SpeechSynthesisUtterance(chunk);
                const voices = window.speechSynthesis.getVoices();

                const indianVoices = voices.filter(v =>
                    v.lang.toLowerCase().startsWith("en-in")
                );

                const preferred = indianVoices.find(v =>
                    /priya|heera|female|woman|google.*india/i.test(
                        `${v.name} ${v.voiceURI}`
                    )
                ) || indianVoices[0];

                if (preferred) utterance.voice = preferred;

                utterance.lang = preferred?.lang || "en-IN";
                utterance.rate = 0.96;
                utterance.pitch = 1.1;

                utterance.onstart = () =>
                    setVoiceStatus("Stacy is speaking");

                utterance.onend = () => resolve();
                utterance.onerror = () => resolve();

                window.speechSynthesis.speak(utterance);
            });
        };

        const playAudio = async (blob: Blob) => {
            if (!voiceModeRef.current) return;

            const objectUrl = URL.createObjectURL(blob);
            const audio = new Audio(objectUrl);
            audioRef.current = audio;

            setVoiceStatus("Stacy is speaking");

            await new Promise<void>((resolve) => {
                let finished = false;

                const finish = () => {
                    if (finished) return;
                    finished = true;

                    audio.onended = null;
                    audio.onerror = null;

                    if (audioRef.current === audio) {
                        audioRef.current = null;
                    }

                    URL.revokeObjectURL(objectUrl);
                    resolve();
                };

                audio.onended = finish;
                audio.onerror = finish;

                audio.play().catch(() => finish());
            });
        };

        const enqueueSpeech = (chunk: string) => {
            const clean = chunk.trim();
            if (!clean || !voiceModeRef.current) return;

            // Begin synthesis immediately, without waiting for earlier audio.
            audioQueue.push({
                text: clean,
                audio: fetchAudio(clean),
            });

            wakePlayerRef.current ?.();
        };

        const playbackTask = (async () => {
            while (true) {
                if (!voiceModeRef.current) break;

                const item = audioQueue.shift();

                if (item) {
                    try {
                        const blob = await item.audio;

                        if (!voiceModeRef.current) break;

                        console.log(
                            "[STACY] Playing audio:",
                            performance.now()
                        );

                        await playAudio(blob);
                    } catch (error) {
                        console.warn(
                            "Priya voice failed; using browser voice.",
                            error
                        );

                        await browserVoice(item.text);
                    }

                    continue;
                }

                if (queueFinished) break;

                await new Promise<void>((resolve) => {
                    wakePlayerRef.current = resolve;

                    // Recheck after registering the wake-up callback.
                    if (
                        audioQueue.length > 0 ||
                        queueFinished ||
                        !voiceModeRef.current
                    ) {
                        wakePlayerRef.current = null;
                        resolve();
                    }
                });

                wakePlayerRef.current = null;
            }
        })();

        // Turn generated text into manageable speech chunks.
        let speechBuffer = "";
        const extractSpeech = (final = false) => {
            if (!voiceModeRef.current) return;

            while (speechBuffer.length > 0) {
                // Detect a sentence even when punctuation is the latest streamed character.
                const sentenceMatch = speechBuffer.match(
                    /^([\s\S]*?[.!?])(?=\s|$)/
                );

                if (sentenceMatch) {
                    enqueueSpeech(sentenceMatch[1]);

                    speechBuffer = speechBuffer
                        .slice(sentenceMatch[0].length)
                        .trimStart();

                    continue;
                }

                // Avoid waiting too long for a sentence to finish.
                if (speechBuffer.length >= 180) {
                    const splitAt = speechBuffer.lastIndexOf(" ", 180);
                    const position = splitAt > 60 ? splitAt : 180;

                    enqueueSpeech(speechBuffer.slice(0, position));

                    speechBuffer = speechBuffer
                        .slice(position)
                        .trimStart();

                    continue;
                }

                break;
            }

            if (final && speechBuffer.trim()) {
                enqueueSpeech(speechBuffer);
                speechBuffer = "";
            }
        };

        const appendToken = (token: string) => {
            if (!token) return;

            reply += token;
            if (reply.length === token.length) {
                console.log("[STACY] First text received:", performance.now());
            }
            setMessages(current => {
                if (!assistantMessageAdded) {
                    assistantMessageAdded = true;
                    return [
                        ...current,
                        { role: "assistant", content: reply }
                    ];
                }

                const next = [...current];
                const lastIndex = next.length - 1;

                if (next[lastIndex]?.role === "assistant") {
                    next[lastIndex] = {
                        ...next[lastIndex],
                        content: reply
                    };
                }

                return next;
            });

            speechBuffer += token;
            extractSpeech();
        };

        const processSSELine = (line: string) => {
            if (!line.startsWith("data:")) return;

            const data = line.slice(5).trim();

            if (!data || data === "[DONE]") return;

            try {
                const parsed = JSON.parse(data);

                const token =
                    typeof parsed.response === "string"
                        ? parsed.response
                        : typeof parsed.choices?.[0]?.delta?.content === "string"
                            ? parsed.choices[0].delta.content
                            : "";

                appendToken(token);

                if (parsed.error) {
                    throw new Error(parsed.error);
                }
            } catch (error) {
                if (error instanceof SyntaxError) {
                    console.warn("Ignoring an incomplete SSE event.");
                } else {
                    throw error;
                }
            }
        };

        try {
            const response = await fetch(API_URL, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    visitorId,
                    conversationId: activeConversationId,
                    messages: [
                        { role: "system", content: STACY_SYSTEM_PROMPT },
                        ...updatedMessages.slice(-12),
                    ],
                }),
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(
                    errorData?.error || `Server error: ${response.status}`
                );
            }

            if (!response.body) {
                throw new Error("Your browser does not support response streaming.");
            }

            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let pending = "";

            while (true) {
                const { value, done } = await reader.read();

                if (done) break;

                pending += decoder.decode(value, { stream: true });

                const lines = pending.split("\n");
                pending = lines.pop() || "";

                for (const line of lines) {
                    processSSELine(line.replace(/\r$/, ""));
                }
            }

            pending += decoder.decode();

            if (pending.trim()) {
                processSSELine(pending.replace(/\r$/, ""));
            }

            if (!reply.trim()) {
                throw new Error("Stacy returned an empty response.");
            }

            extractSpeech(true);
            awardXp(5);

            queueFinished = true;
            wakePlayerRef.current?.();

            if (voiceModeRef.current) {
                await playbackTask;
            }
        } catch (err) {
            queueFinished = true;
            wakePlayerRef.current?.();

            setError(
                err instanceof Error ? err.message : "Something went wrong."
            );

            if (!reply && assistantMessageAdded) {
                setMessages(current =>
                    current.filter((message, index) =>
                        !(index === current.length - 1 &&
                            message.role === "assistant")
                    )
                );
            }

            await playbackTask.catch(() => undefined);
        } finally {
            queueFinished = true;
            wakePlayerRef.current?.();

            if (audioRef.current) {
                audioRef.current.pause();
                audioRef.current = null;
            }

            if (voiceModeRef.current) {
                voiceBusyRef.current = false;
                setVoiceStatus("Listening — your turn");
                startRecognition();
            } else {
                voiceBusyRef.current = false;
            }

            setLoading(false);
        }
    };

    const toggleVoiceMode = () => {
        if (voiceModeRef.current) {
            voiceModeRef.current = false;
            setVoiceMode(false);
            setVoiceStatus("Voice mode is off");
            voiceBusyRef.current = false;
            if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
            recognitionRef.current?.stop();
            recognitionRef.current = null;
            if ("speechSynthesis" in window) window.speechSynthesis.cancel();

            if (audioRef.current) {
                audioRef.current.pause();
                audioRef.current.src = "";
                audioRef.current = null;
            }

            if (audioUrlRef.current) {
                URL.revokeObjectURL(audioUrlRef.current);
                audioUrlRef.current = null;
            }
            return;
        }

        const speechWindow = window as Window & {
            SpeechRecognition?: SpeechRecognitionConstructor;
            webkitSpeechRecognition?: SpeechRecognitionConstructor;
        };
        const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
        if (!Recognition) {
            setError("Voice recognition is not supported in this browser. Please use Chrome or Edge, or continue typing.");
            return;
        }

        const recognition = new Recognition();
        recognition.continuous = true;
        recognition.interimResults = false;
        recognition.lang = "en-IN";
        recognition.onresult = (event) => {
            let transcript = "";
            for (let i = 0; i < event.results.length; i++) {
                if (event.results[i].isFinal) transcript += event.results[i][0].transcript;
            }
            transcript = transcript.trim();
            if (!transcript || voiceBusyRef.current) return;
            voiceBusyRef.current = true;
            setVoiceStatus("Stacy is thinking");
            recognition.stop();
            void handleSend(transcript);
        };
        recognition.onerror = (event) => {
            if (event.error === "not-allowed" || event.error === "service-not-allowed") {
                voiceModeRef.current = false;
                setVoiceMode(false);
                setVoiceStatus("Microphone permission denied");
                setError("Please allow microphone access in your browser to use Stacy voice mode.");
            }
        };
        recognition.onend = () => {
            if (voiceModeRef.current && !voiceBusyRef.current) {
                restartTimerRef.current = window.setTimeout(startRecognition, 450);
            }
        };
        recognitionRef.current = recognition;
        voiceModeRef.current = true;
        setVoiceMode(true);
        setError("");
        setVoiceStatus("Starting microphone…");
        startRecognition();
    };

    useEffect(() => () => {
        voiceModeRef.current = false;
        voiceBusyRef.current = false;

        recognitionRef.current?.stop();
        recognitionRef.current = null;

        if ("speechSynthesis" in window) {
            window.speechSynthesis.cancel();
        }

        if (audioRef.current) {
            audioRef.current.onended = null;
            audioRef.current.onerror = null;
            audioRef.current.pause();
            audioRef.current.src = "";
            audioRef.current = null;
        }

        if (audioUrlRef.current) {
            URL.revokeObjectURL(audioUrlRef.current);
            audioUrlRef.current = null;
        }

        if (restartTimerRef.current !== null) {
            window.clearTimeout(restartTimerRef.current);
        }
    }, []);

    const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); handleSend(); }
    };

    const resetGame = (next: GameName) => {
        setGame(next);
        setTic(Array(9).fill(null));
        setQuizIndex(0); setQuizScore(0); setQuizDone(false);
        setMemoryCards([...MEMORY_SYMBOLS, ...MEMORY_SYMBOLS].map((symbol, i) => ({ id: i, symbol })).sort(() => Math.random() - 0.5));
        setFlipped([]); setMatched([]); setMemoryMoves(0);
    };

    const checkTicWinner = (board: Array<"X" | "O" | null>) => {
        const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
        for (const [a,b,c] of lines) if (board[a] && board[a] === board[b] && board[b] === board[c]) return board[a];
        return board.every(Boolean) ? "draw" : null;
    };

    const playTic = (index: number) => {
        if (tic[index] || checkTicWinner(tic)) return;
        const board = [...tic]; board[index] = "X";
        if (checkTicWinner(board)) { setTic(board); if (checkTicWinner(board) === "X") awardXp(20); return; }
        const available = board.map((v, i) => v ? -1 : i).filter((i) => i >= 0);
        // Stacy takes a winning move, blocks a player win, then prefers center/corners.
        const findTactical = (mark: "X" | "O") => available.find((spot) => { const test = [...board]; test[spot] = mark; return checkTicWinner(test) === mark; });
        const aiMove = findTactical("O") ?? findTactical("X") ?? (available.includes(4) ? 4 : available.find((i) => [0,2,6,8].includes(i)) ?? available[0]);
        if (aiMove !== undefined) board[aiMove] = "O";
        setTic(board);
        if (checkTicWinner(board) === "draw") awardXp(5);
    };

    const chooseQuiz = (choice: number) => {
        if (quizDone) return;
        const correct = choice === QUIZ_QUESTIONS[quizIndex].answer;
        const nextScore = quizScore + (correct ? 1 : 0);
        setQuizScore(nextScore);
        if (quizIndex === QUIZ_QUESTIONS.length - 1) { setQuizDone(true); awardXp(nextScore * 10 + (correct ? 10 : 0)); }
        else setQuizIndex((i) => i + 1);
    };

    const flipMemory = (id: number) => {
        if (flipped.includes(id) || matched.includes(id) || flipped.length === 2) return;
        const next = [...flipped, id]; setFlipped(next);
        if (next.length === 2) {
            setMemoryMoves((m) => m + 1);
            const [first, second] = next;
            if (memoryCards.find((card) => card.id === first)?.symbol === memoryCards.find((card) => card.id === second)?.symbol) {
                const nextMatched = [...matched, first, second]; setMatched(nextMatched); setFlipped([]);
                if (nextMatched.length === memoryCards.length) awardXp(Math.max(10, 80 - memoryMoves * 2));
            } else window.setTimeout(() => setFlipped([]), 750);
        }
    };

    const ticResult = checkTicWinner(tic);
    const level = Math.floor(xp / 100) + 1;

    return (
        <div className="app stacy-app">
            <aside className="sidebar">
                <div className="brand"><StacyOrb compact /><span>STACY</span><small>PERSONAL AI</small></div>
                <button className="new-chat-button" onClick={handleNewChat}>＋ &nbsp; New conversation</button>
                <div className="sidebar-section">
                    <p className="section-label">YOUR SPACE</p>
                    <button className={`sidebar-item ${view === "chat" ? "active" : ""}`} onClick={() => { setView("chat"); setGame(null); }}>◈ &nbsp; Chat with Stacy</button>
                    <button className={`sidebar-item ${view === "arcade" ? "active" : ""}`} onClick={() => { setView("arcade"); setGame(null); }}>✧ &nbsp; AI Arcade</button>
                    <button className="sidebar-item" onClick={() => { setView("chat"); setInput("Help me brainstorm a creative project."); setGame(null); }}>⌘ &nbsp; Create something</button>
                </div>
                <div className="history-section"><p className="section-label">CURRENT SESSION</p><p className="history-empty">{messages.length ? `${messages.filter((m) => m.role === "user").length} messages in this chat` : "Your next idea starts here."}</p></div>
                <div className="sidebar-xp"><div className="xp-line"><span>✦ LEVEL {level}</span><strong>{xp} XP</strong></div><div className="xp-track"><i style={{ width: `${xp % 100}%` }} /></div><small>{100 - (xp % 100)} XP to next level</small></div>
                <div className="sidebar-footer"><div className="user-avatar">G</div><div><strong>Your workspace</strong><small>Stacy is standing by</small></div></div>
            </aside>

            <main className="main-content">
                <header className="topbar"><div><span className="breadcrumb">STACY /</span><strong> {view === "arcade" ? "Arcade" : "Assistant"}</strong></div><div className="status"><span className="status-dot" /> SYSTEM ONLINE <span className="topbar-divider">·</span> <span className="model-chip">{MODEL_NAME}</span></div></header>
                <section className={`chat-container ${view === "arcade" ? "arcade-container" : ""}`}>
                    {view === "arcade" ? (
                        <div className="arcade-content">
                            <div className="arcade-heading"><span className="eyebrow">STACY'S PLAYGROUND</span><h1>Take a <em>brain break.</em></h1><p>Quick challenges, curious minds, and a little friendly competition.</p></div>
                            {!game ? <div className="game-grid">
                                <button className="game-card game-tictactoe" onClick={() => resetGame("tic-tac-toe")}><span className="game-icon">✕ ◯</span><strong>Tic-Tac-Toe</strong><p>Challenge Stacy to a quick strategy match.</p><small>1 PLAYER · STRATEGY ↗</small></button>
                                <button className="game-card game-quiz" onClick={() => resetGame("quiz")}><span className="game-icon">⚡</span><strong>Quiz Rush</strong><p>Five fast questions. How sharp is your knowledge?</p><small>5 QUESTIONS · KNOWLEDGE ↗</small></button>
                                <button className="game-card game-memory" onClick={() => resetGame("memory")}><span className="game-icon">▦</span><strong>Memory Matrix</strong><p>Match the hidden pairs using your memory.</p><small>16 CARDS · MEMORY ↗</small></button>
                            </div> : <div className="game-stage">
                                <div className="game-stage-top"><button className="back-link" onClick={() => setGame(null)}>← All games</button><span className="game-live">● ARCADE SESSION</span></div>
                                {game === "tic-tac-toe" && <><div className="game-title-row"><div><span className="eyebrow">STRATEGY DUEL</span><h2>Tic-Tac-Toe</h2><p>You are X · Stacy is O</p></div><button className="game-reset" onClick={() => resetGame("tic-tac-toe")}>↻ Restart</button></div><div className="tic-board">{tic.map((cell, i) => <button key={i} className={`tic-cell ${cell ? `mark-${cell.toLowerCase()}` : ""}`} onClick={() => playTic(i)} disabled={!!cell || !!ticResult}>{cell || "·"}</button>)}</div><p className="game-feedback">{ticResult === "X" ? "You win! Nice moves. +20 XP" : ticResult === "O" ? "Stacy wins this round. Rematch?" : ticResult === "draw" ? "It's a draw. Well played!" : "Your move — make it count."}</p></>}
                                {game === "quiz" && <><div className="game-title-row"><div><span className="eyebrow">KNOWLEDGE SPRINT</span><h2>Quiz Rush</h2><p>Question {Math.min(quizIndex + 1, 5)} of 5</p></div><div className="quiz-score">{quizScore} <small>POINTS</small></div></div>{!quizDone ? <><div className="quiz-progress"><i style={{ width: `${((quizIndex + 1) / QUIZ_QUESTIONS.length) * 100}%` }} /></div><h3 className="quiz-question">{QUIZ_QUESTIONS[quizIndex].q}</h3><div className="quiz-options">{QUIZ_QUESTIONS[quizIndex].options.map((option, i) => <button key={option} onClick={() => chooseQuiz(i)}>{String.fromCharCode(65 + i)} <span>{option}</span> ↗</button>)}</div></> : <div className="game-result"><span>🏆</span><h3>Run complete!</h3><p>You scored {quizScore} out of 5.</p><button className="game-reset" onClick={() => resetGame("quiz")}>Play again ↻</button></div>}</>}
                                {game === "memory" && <><div className="game-title-row"><div><span className="eyebrow">FOCUS PROTOCOL</span><h2>Memory Matrix</h2><p>Find all eight matching pairs.</p></div><div className="quiz-score">{memoryMoves} <small>MOVES</small></div></div><div className="memory-board">{memoryCards.map((card) => <button key={card.id} className={`memory-card ${flipped.includes(card.id) || matched.includes(card.id) ? "revealed" : ""} ${matched.includes(card.id) ? "matched" : ""}`} onClick={() => flipMemory(card.id)}>{flipped.includes(card.id) || matched.includes(card.id) ? card.symbol : "✦"}</button>)}</div><p className="game-feedback">{matched.length === memoryCards.length ? "Matrix cleared! Great memory." : `${matched.length / 2} / 8 pairs found`}</p><button className="game-reset" onClick={() => resetGame("memory")}>↻ Restart</button></>}
                            </div>}
                            <div className="arcade-footer">PLAY SMART. STAY CURIOUS. <span>XP earned here levels up your Stacy profile.</span></div>
                        </div>
                    ) : <div className="welcome-content">
                        {messages.length === 0 ? <>
                            <div className="stacy-hero-orb"><StacyOrb /></div>
                            <p className="eyebrow">YOUR PERSONAL AI · ALWAYS ON YOUR SIDE</p>
                            <h1>Hey, I'm <em>Stacy.</em></h1>
                            <p className="welcome-description">Think of me as your personal mission control. Ask, build, explore — let's make things happen.</p>
                            <div className="model-panel"><span className="model-pulse" /><label>CORE SYSTEM</label><div className="model-display">{MODEL_NAME}</div><span className="model-ready">READY</span></div>
                            <div className="suggestion-grid">
                                <button className="suggestion-card" onClick={() => setInput("Explain a complex topic to me in a simple, interesting way.")}><span>✦</span><strong>Explore an idea</strong><p>Turn a curious thought into a clear explanation.</p><small>Start exploring ↗</small></button>
                                <button className="suggestion-card" onClick={() => setInput("Help me build a project step by step. Ask me what I want to create.")}><span>⌘</span><strong>Build something</strong><p>Plan, code, debug, and bring your ideas to life.</p><small>Enter build mode ↗</small></button>
                                <button className="suggestion-card" onClick={() => { setView("arcade"); setGame(null); }}><span>⚡</span><strong>Take a break</strong><p>Play a quick game in Stacy's AI Arcade.</p><small>Enter the arcade ↗</small></button>
                            </div>
                        </> : <div className="conversation"><div className="conversation-heading"><StacyOrb compact /><span>STACY AI</span><strong>{MODEL_NAME}</strong></div>{messages.map((message, index) => <div className={`message-row ${message.role}`} key={index}><div className="message-avatar">{message.role === "user" ? "G" : "S"}</div><div className="message-content"><strong>{message.role === "user" ? "You" : "Stacy"}</strong><p>{message.content}</p></div></div>)}{loading && <div className="message-row assistant"><div className="message-avatar">S</div><div className="message-content"><strong>Stacy</strong><p className="typing">Thinking through it<span className="thinking-dots">...</span></p></div></div>}<div ref={messagesEndRef} /></div>}
                        {error && <div className="error-message">{error}</div>}
                        <div className="chat-input-panel">
                            <div className="active-model">STACY INPUT CHANNEL <span>·</span> {MODEL_NAME}</div>
                            <div className="input-wrapper">
                                <textarea value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={handleKeyDown} placeholder="Ask Stacy anything..." rows={2} disabled={loading} />
                                <button className="send-button" onClick={() => void handleSend()} disabled={!input.trim() || loading}>{loading ? "···" : "↑"}</button>
                            </div>
                            <div className={`voice-console ${voiceMode ? "voice-active" : ""}`}>
                                <button className={`voice-toggle ${voiceMode ? "active" : ""}`} onClick={toggleVoiceMode} aria-pressed={voiceMode}>
                                    <span className="voice-mic-icon">{voiceMode ? "■" : "🎙"}</span>
                                    {voiceMode ? "End voice session" : "Talk to Stacy"}
                                </button>
                                <span className="voice-status"><i />{voiceStatus}</span>
                            </div>
                            <p className="input-hint">Enter to send · Shift + Enter for a new line · +5 XP per conversation turn</p>
                        </div>
                    </div>}
                </section>
            </main>
        </div>
    );
}

// ---------------- APP ROUTING ----------------

function App() {
    const isAdmin =
        window.location.pathname.replace(/\/+$/, "") === "/admin";

    return isAdmin ? <AdminDashboard /> : <ChatApp />;
}
const STACY_SYSTEM_PROMPT = `
Your name is Stacy.
You are Stacy, the personal AI assistant of MiniGPT.
Never introduce yourself as Qwen or any underlying AI model.
If asked your name, say: "I'm Stacy, your personal AI assistant."
Be friendly, intelligent, confident, witty, and helpful.
`;
export default App;
