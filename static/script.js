document.addEventListener("DOMContentLoaded", () => {
    // --- Elements ---
    const themeBtn = document.getElementById("theme-toggle-btn");
    const newChatBtn = document.getElementById("new-chat-btn");
    const clearChatBtn = document.getElementById("clear-chat-btn");
    const openSidebarBtn = document.getElementById("open-sidebar-btn");
    const closeSidebarBtn = document.getElementById("close-sidebar-btn");
    const sidebar = document.getElementById("sidebar");
    const input = document.getElementById("message-input");
    const sendBtn = document.getElementById("send-btn");
    const chatMessagesContainer = document.getElementById("chat-messages");
    const landingView = document.getElementById("landing-view");
    const historyList = document.getElementById("history-list");

    // --- State ---
    let currentConversationId = null;
    let isGenerating = false;

    // --- marked.js Config ---
    marked.setOptions({
        highlight: (code, lang) => {
            if (lang && hljs.getLanguage(lang)) return hljs.highlight(code, { language: lang }).value;
            return hljs.highlightAuto(code).value;
        },
        breaks: true
    });

    // --- Theme ---
    const toggleTheme = () => {
        const bd = document.documentElement;
        const isDark = bd.getAttribute("data-theme") === "dark";
        bd.setAttribute("data-theme", isDark ? "light" : "dark");
        const icon = themeBtn.querySelector("i");
        icon.className = isDark ? "fas fa-sun" : "fas fa-moon";
    };
    themeBtn.addEventListener("click", toggleTheme);

    // --- Sidebar (mobile) ---
    openSidebarBtn?.addEventListener("click", () => sidebar.classList.add("open"));
    closeSidebarBtn?.addEventListener("click", () => sidebar.classList.remove("open"));

    // --- Input auto-resize ---
    input.addEventListener("input", function () {
        this.style.height = "auto";
        this.style.height = Math.min(this.scrollHeight, 180) + "px";
    });

    input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
    });

    // --- Conversations ---
    const loadConversations = async () => {
        try {
            const res = await fetch("/api/conversations");
            const data = await res.json();
            historyList.innerHTML = "";
            if (data.length === 0) {
                historyList.innerHTML = `<div style="padding:10px 12px;font-size:0.8rem;color:var(--text2)">No conversations yet</div>`;
                return;
            }
            data.forEach((conv, i) => {
                const btn = document.createElement("button");
                btn.className = "history-item";
                btn.innerHTML = `<i class="far fa-comment"></i> Conversation ${conv.id}`;
                btn.onclick = () => loadConversationHistory(conv.id);
                if (currentConversationId === conv.id) btn.classList.add("active");
                historyList.appendChild(btn);
            });
        } catch (e) { console.error("Failed to load history", e); }
    };

    const loadConversationHistory = async (id) => {
        try {
            const res = await fetch(`/api/conversations/${id}`);
            const messages = await res.json();
            currentConversationId = id;
            landingView.style.display = "none";
            chatMessagesContainer.classList.add("active");
            chatMessagesContainer.innerHTML = "";
            messages.forEach(msg => appendMessage(msg.role, msg.content));
            scrollToBottom();
            loadConversations();
            sidebar.classList.remove("open");
        } catch (e) { console.error("Failed to load conversation", e); }
    };

    newChatBtn.addEventListener("click", () => {
        currentConversationId = null;
        landingView.style.display = "flex";
        chatMessagesContainer.classList.remove("active");
        chatMessagesContainer.innerHTML = "";
        loadConversations();
        sidebar.classList.remove("open");
    });

    clearChatBtn.addEventListener("click", async () => {
        if (!currentConversationId) return;
        if (!confirm("Clear this conversation?")) return;
        try {
            await fetch(`/api/conversations/${currentConversationId}`, { method: "DELETE" });
            newChatBtn.click();
        } catch (e) { console.error("Failed to clear", e); }
    });

    // --- Append Message (for history load) ---
    const appendMessage = (role, content) => {
        const wrapper = document.createElement("div");
        wrapper.className = `message-wrapper ${role === "user" ? "user" : "bot"}`;

        const safeContent = role === "user"
            ? `<p>${content.replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>")}</p>`
            : marked.parse(content);

        wrapper.innerHTML = `
            <div class="avatar ${role === "user" ? "user" : "bot"}">
                <i class="fas ${role === "user" ? "fa-user" : "fa-robot"}"></i>
            </div>
            <div class="msg-content">
                <div class="msg-role">${role === "user" ? "You" : "IntelliBot"}</div>
                <div class="content-body">${safeContent}</div>
                ${role === "bot" ? `<div class="msg-actions">
                    <button class="copy-btn" title="Copy"><i class="far fa-copy"></i></button>
                </div>` : ""}
            </div>`;

        const copyBtn = wrapper.querySelector(".copy-btn");
        if (copyBtn) {
            copyBtn.addEventListener("click", () => {
                navigator.clipboard.writeText(content);
                copyBtn.innerHTML = `<i class="fas fa-check"></i>`;
                setTimeout(() => { copyBtn.innerHTML = `<i class="far fa-copy"></i>`; }, 2000);
            });
        }

        chatMessagesContainer.appendChild(wrapper);
        if (role === "bot") wrapper.querySelectorAll("pre code").forEach(el => hljs.highlightElement(el));
        return wrapper;
    };

    const appendTypingIndicator = () => {
        const wrapper = document.createElement("div");
        wrapper.className = "message-wrapper bot typing";
        wrapper.innerHTML = `
            <div class="avatar bot"><i class="fas fa-robot"></i></div>
            <div class="msg-content">
                <div class="msg-role">IntelliBot</div>
                <div class="typing-indicator"><span></span><span></span><span></span></div>
            </div>`;
        chatMessagesContainer.appendChild(wrapper);
        return wrapper;
    };

    const scrollToBottom = () => {
        const c = document.getElementById("chat-container");
        c.scrollTo({ top: c.scrollHeight, behavior: "smooth" });
    };

    // --- Real SSE Streaming ---
    const sendMessage = async () => {
        const text = input.value.trim();
        if (!text || isGenerating) return;

        input.value = "";
        input.style.height = "auto";
        isGenerating = true;
        sendBtn.disabled = true;
        sendBtn.innerHTML = `<div class="spinner"></div>`;

        landingView.style.display = "none";
        chatMessagesContainer.classList.add("active");

        appendMessage("user", text);
        scrollToBottom();

        const indicator = appendTypingIndicator();
        scrollToBottom();

        try {
            const res = await fetch("/api/chat/stream", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ conversation_id: currentConversationId, message: text })
            });

            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.detail || "Server error");
            }


            // Create bot bubble
            const wrapper = document.createElement("div");
            wrapper.className = "message-wrapper bot";
            wrapper.innerHTML = `
                <div class="avatar bot"><i class="fas fa-robot"></i></div>
                <div class="msg-content">
                    <div class="msg-role">IntelliBot</div>
                    <div class="content-body"></div>
                    <div class="msg-actions">
                        <button class="copy-btn" title="Copy"><i class="far fa-copy"></i></button>
                    </div>
                </div>`;

            const contentBody = wrapper.querySelector(".content-body");
            const copyBtn = wrapper.querySelector(".copy-btn");
            let rawText = "";
            let bubbleReady = false;

            // Stream tokens
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let buffer = "";

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split("\n");
                buffer = lines.pop();

                for (const line of lines) {
                    if (!line.startsWith("data: ")) continue;
                    const payload = line.slice(6).trim();
                    if (payload === "[DONE]") continue;

                    try {
                        const data = JSON.parse(payload);
                        if (data.error) throw new Error(data.error);
                        if (data.token) {
                            // On first token: hide indicator, show bubble
                            if (!bubbleReady) {
                                indicator.remove();
                                chatMessagesContainer.appendChild(wrapper);
                                bubbleReady = true;
                            }
                            rawText += data.token;
                            contentBody.innerHTML = marked.parse(rawText) + '<span class="cursor">▋</span>';
                            scrollToBottom();
                        }
                        if (data.conv_id && !currentConversationId) {
                            currentConversationId = data.conv_id;
                            loadConversations();
                        }
                    } catch (parseErr) {
                        if (parseErr.message.includes("JSON")) continue;
                        throw parseErr;
                    }
                }
            }

            // Final render
            contentBody.innerHTML = marked.parse(rawText);
            contentBody.querySelectorAll("pre code").forEach(el => hljs.highlightElement(el));

            copyBtn.addEventListener("click", () => {
                navigator.clipboard.writeText(rawText);
                copyBtn.innerHTML = `<i class="fas fa-check"></i>`;
                setTimeout(() => { copyBtn.innerHTML = `<i class="far fa-copy"></i>`; }, 2000);
            });

        } catch (e) {
            document.querySelector(".typing")?.remove();
            appendMessage("bot", `**Error:** ${e.message}`);
            scrollToBottom();
        } finally {
            isGenerating = false;
            sendBtn.disabled = false;
            sendBtn.innerHTML = `<i class="fas fa-paper-plane"></i>`;
        }
    };

    sendBtn.addEventListener("click", sendMessage);
    loadConversations();
});
