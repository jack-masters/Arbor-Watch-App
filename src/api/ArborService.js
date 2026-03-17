import { Capacitor, CapacitorHttp } from "@capacitor/core";

const ARBOR_LOGIN_BASE = "https://login.arbor.sc";

const DEFAULT_HEADERS = {
  Accept: "application/json, text/plain, */*",
  "Content-Type": "application/json",
  "X-Requested-With": "XMLHttpRequest"
};

function stripHtml(value) {
  if (value == null) return null;
  return String(value).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || null;
}

function parseDueDate(value) {
  if (!value) return null;

  const dueMatch = String(value).match(/\(Due\s([^\)]+)\)/i);
  if (!dueMatch) return null;

  const parsed = new Date(dueMatch[1]);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function toIsoDateOrNull(value) {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function toIsoFromDateAndTime(dateText, timeText) {
  if (!dateText || !timeText) return null;
  const normalizedTime = timeText.length === 4 ? `0${timeText}` : timeText;
  const candidate = new Date(`${dateText} ${normalizedTime}`);
  if (Number.isNaN(candidate.getTime())) return null;
  return candidate.toISOString();
}

function getCalendarValue(response) {
  if (!response) return null;
  if (Array.isArray(response.items) && response.items[0]?.fields?.response?.value) return response.items[0].fields.response.value;
  if (response?.fields?.response?.value) return response.fields.response.value;
  if (response?.value) return response.value;
  if (response?.content) return response.content;
  return null;
}

function parseCalendarPages(value) {
  const pages = Array.isArray(value?.pages) ? value.pages : [];
  const events = [];

  pages.forEach((page) => {
    const html = page?.html || page?.content || "";
    if (!html || typeof DOMParser === "undefined") return;

    const doc = new DOMParser().parseFromString(html, "text/html");
    const eventEls = Array.from(doc.querySelectorAll(".mis-cal-event"));

    eventEls.forEach((el) => {
      const title =
        el.querySelector("b.title")?.textContent?.trim() ||
        el.querySelector(".title")?.textContent?.trim() ||
        null;
      if (!title) return;

      const timeText =
        el.querySelector(".mis-cal-event-time span")?.textContent?.trim() ||
        el.querySelector(".mis-cal-event-time")?.textContent?.trim() ||
        null;

      const timeMatch = timeText?.match(/(\d{1,2}:\d{2})\s*[-–—]\s*(\d{1,2}:\d{2})/);
      const startTime = timeMatch?.[1] || null;
      const endTime = timeMatch?.[2] || null;

      const td = el.closest("td,th");
      const table = el.closest("table");

      let dateText = td?.getAttribute("data-date") || td?.getAttribute("data-datetime") || null;
      if (!dateText && td && table) {
        const row = td.parentElement;
        const cols = row ? Array.from(row.children).filter((c) => c.tagName === "TD" || c.tagName === "TH") : [];
        const tdIndex = cols.indexOf(td);
        const headerRow = table.querySelector("thead tr");
        const headerCells = headerRow ? Array.from(headerRow.children).filter((c) => c.tagName === "TD" || c.tagName === "TH") : [];
        const headerCell = tdIndex >= 0 ? headerCells[tdIndex] : null;
        dateText = headerCell?.getAttribute("data-date") || headerCell?.getAttribute("data-datetime") || null;
      }

      const start = toIsoFromDateAndTime(dateText, startTime) || toIsoDateOrNull(dateText);
      const end = toIsoFromDateAndTime(dateText, endTime) || null;

      events.push({
        id: String(el.getAttribute("data-eventid") || el.getAttribute("ajax-link") || `${title}-${start || "no-start"}`),
        title,
        start,
        end,
        location: null,
        rawType: "calendar"
      });
    });
  });

  return events;
}

function findLikelyEvents(node, events = []) {
  if (Array.isArray(node)) {
    node.forEach((entry) => findLikelyEvents(entry, events));
    return events;
  }

  if (!node || typeof node !== "object") {
    return events;
  }

  const title = node.title || node.name || node.summary || node.eventName || null;
  const start = node.start || node.startDate || node.start_date || node.startsAt || node.start_at || null;
  const end = node.end || node.endDate || node.end_date || node.endsAt || node.end_at || null;

  if (title && (start || end)) {
    events.push({
      id: String(node.id || node.event_id || `${title}-${start || "unknown"}`),
      title: String(title),
      start: toIsoDateOrNull(start),
      end: toIsoDateOrNull(end),
      location: node.location || node.room || null,
      rawType: node.type || node.category || null
    });
  }

  Object.keys(node).forEach((key) => {
    findLikelyEvents(node[key], events);
  });

  return events;
}

export default class ArborService {
  constructor(options = {}) {
    this.contextSchool = options.contextSchool || null;
    this.onDebug = typeof options.onDebug === "function" ? options.onDebug : null;
  }

  debug(message, meta = null) {
    if (meta) {
      console.log(`[ArborService] ${message}`, meta);
    } else {
      console.log(`[ArborService] ${message}`);
    }

    if (!this.onDebug) return;
    this.onDebug({
      timestamp: new Date().toISOString(),
      message,
      meta
    });
  }

  async fetchJson(url, { method = "GET", body, headers = {} } = {}) {
    this.debug(`HTTP ${method} ${url}`);
    const mergedHeaders = { ...DEFAULT_HEADERS, ...headers };

    try {
      if (Capacitor.isNativePlatform()) {
        const nativeResponse = await CapacitorHttp.request({
          url,
          method,
          headers: mergedHeaders,
          data: body || undefined,
          connectTimeout: 15000,
          readTimeout: 20000
        });

        const json = typeof nativeResponse.data === "object"
          ? nativeResponse.data
          : (() => {
              try {
                return JSON.parse(nativeResponse.data || "{}");
              } catch {
                return {};
              }
            })();

        this.debug(`HTTP(native) ${method} ${url} -> ${nativeResponse.status}`, {
          success: json?.success,
          keys: Object.keys(json || {})
        });

        if (nativeResponse.status < 200 || nativeResponse.status >= 300) {
          const message = json.error || json.message || `Arbor request failed (${nativeResponse.status})`;
          throw new Error(`${message} [${method} ${url}]`);
        }

        return json;
      }

      const response = await fetch(url, {
        method,
        headers: mergedHeaders,
        body: body ? JSON.stringify(body) : undefined,
        credentials: "include"
      });

      const json = await response.json().catch(() => ({}));

      this.debug(`HTTP(web) ${method} ${url} -> ${response.status}`, {
        ok: response.ok,
        success: json?.success,
        keys: Object.keys(json || {})
      });

      if (!response.ok) {
        const message = json.error || json.message || `Arbor request failed (${response.status})`;
        throw new Error(`${message} [${method} ${url}]`);
      }

      return json;
    } catch (error) {
      this.debug(`HTTP failure ${method} ${url}`, {
        errorMessage: error?.message || String(error),
        platform: Capacitor.getPlatform()
      });
      throw error;
    }
  }

  schoolHeaders(extraHeaders = {}) {
    const schoolHeaderValue = extraHeaders["X-Context-School"] || this.contextSchool;
    return {
      ...(schoolHeaderValue ? { "X-Context-School": schoolHeaderValue } : {}),
      ...extraHeaders
    };
  }

  async resolveSchoolUrl(email, password, schoolUrlOverride = null) {
    if (schoolUrlOverride) {
      this.debug("Using provided school URL override", { schoolUrlOverride });
      return schoolUrlOverride;
    }

    this.debug("Resolving school URL from Arbor login endpoint");

    const searchResponse = await this.fetchJson(`${ARBOR_LOGIN_BASE}/applications/search-by-email`, {
      method: "POST",
      body: { email, password },
      headers: {
        Origin: ARBOR_LOGIN_BASE,
        Referer: ARBOR_LOGIN_BASE
      }
    });

    const schoolUrl = searchResponse?.payload?.[0]?.sisUrl;
    if (!schoolUrl) {
      throw new Error("Unable to resolve school URL from Arbor login endpoint.");
    }

    this.debug("Resolved school URL", { schoolUrl });

    return schoolUrl;
  }

  async loginToSchool(schoolUrl, email, password) {
    this.debug("Logging into school", { schoolUrl });
    const response = await this.fetchJson(`${schoolUrl}/auth/login`, {
      method: "POST",
      body: {
        items: [
          {
            username: email,
            password
          }
        ]
      },
      headers: this.schoolHeaders()
    });

    if (!response?.success) {
      throw new Error("Arbor login did not return success.");
    }

    const sessionId = response?.items?.[0]?.session_id;
    if (!sessionId) {
      throw new Error("Arbor session ID missing from login response.");
    }

    this.debug("School login succeeded", { sessionIdPresent: Boolean(sessionId) });

    return { sessionId };
  }

  async getCurrentUserSettings(schoolUrl, sessionId) {
    this.debug("Fetching current user settings", { schoolUrl });
    const response = await this.fetchJson(`${schoolUrl}/auth/current-user-settings/format/json`, {
      method: "POST",
      body: { from: "session.initialiseSession" },
      headers: this.schoolHeaders({
        "X-Context-School": this.contextSchool || schoolUrl,
        "X-Context-Session": sessionId
      })
    });

    if (!response?.success) {
      throw new Error("Failed to fetch current user settings.");
    }

    const userData = response?.items?.[0];
    if (!userData?.userId || !userData?.jwt) {
      throw new Error("Arbor user settings are missing userId or jwt token.");
    }

    this.debug("Fetched current user settings", {
      userId: userData.userId,
      displayName: userData.display_name || null
    });

    return {
      userId: userData.userId,
      jwtToken: userData.jwt,
      displayName: userData.display_name || null,
      organizationName: userData.organizationName || null,
      sessionId: userData.session_id || sessionId
    };
  }

  async fetchCalendar({ schoolUrl, userId, sessionId, startDate, endDate }) {
    this.debug("Fetching calendar", { schoolUrl, userId, startDate, endDate });
    const response = await this.fetchJson(`${schoolUrl}/calendar-entry/list-static/format/json/`, {
      method: "POST",
      body: {
        action_params: {
          view: "multiday",
          startDate,
          endDate,
          filters: [
            {
              field_name: "object",
              value: {
                _objectTypeId: 1,
                _objectId: userId
              }
            }
          ]
        }
      },
      headers: this.schoolHeaders({
        "X-Context-Session": sessionId
      })
    });

    if (!response?.success) {
      throw new Error("Calendar fetch failed.");
    }

    const calendarValue = getCalendarValue(response);
    const parsedEvents = parseCalendarPages(calendarValue);

    const unique = new Map();
    parsedEvents.forEach((event) => {
      const key = `${event.id}-${event.start || ""}-${event.title}`;
      if (!unique.has(key)) unique.set(key, event);
    });

    this.debug("Calendar parsed", { count: unique.size });

    return Array.from(unique.values());
  }

  parseDashboardAssignments(dashboardResponse) {
    const homeworkContainer = dashboardResponse?.content?.[1]?.content;
    if (!Array.isArray(homeworkContainer)) return [];

    const overdueSection = homeworkContainer[1];
    const dueSection = homeworkContainer[2];
    const sections = [overdueSection, dueSection].filter(Boolean);

    const assignments = [];

    sections.forEach((section) => {
      const rows = Array.isArray(section?.content) ? section.content : [];
      rows.forEach((row) => {
        if (row?.componentName !== "Arbor.container.PropertyRow") return;

        const value = String(row?.props?.value || "");
        const title = value.match(/<b>(.*?)<\/b>/i)?.[1] || stripHtml(value) || "Untitled assignment";
        const dueDate = parseDueDate(value);

        assignments.push({
          id: String(row?.props?.eventListener?.url || `${title}-${dueDate || "no-date"}`),
          title,
          dueDate,
          description: stripHtml(row?.props?.description),
          url: row?.props?.eventListener?.url || null
        });
      });
    });

    return assignments;
  }

  async fetchAssignments({ schoolUrl, jwtToken, sessionId }) {
    this.debug("Fetching assignments", { schoolUrl });
    const response = await this.fetchJson(`${schoolUrl}/students/home-ui/dashboard`, {
      method: "POST",
      body: {},
      headers: this.schoolHeaders({
        Authorization: `Bearer ${jwtToken}`,
        "X-Context-Session": sessionId
      })
    });

    const assignments = this.parseDashboardAssignments(response);
    this.debug("Assignments parsed", { count: assignments.length });
    return assignments;
  }

  async refreshWithAuth(auth) {
    if (!auth?.schoolUrl || !auth?.sessionId || !auth?.jwtToken || !auth?.userId) {
      throw new Error("Saved login is incomplete. Please login again.");
    }

    this.contextSchool = auth.contextSchool || this.contextSchool || auth.schoolUrl;
    this.debug("Refreshing with saved auth", {
      schoolUrl: auth.schoolUrl,
      userId: auth.userId,
      contextSchool: this.contextSchool
    });

    const today = new Date();
    const end = new Date(today);
    end.setDate(end.getDate() + 14);

    const startDate = today.toISOString().slice(0, 10);
    const endDate = end.toISOString().slice(0, 10);

    const [calendar, assignments] = await Promise.all([
      this.fetchCalendar({
        schoolUrl: auth.schoolUrl,
        userId: auth.userId,
        sessionId: auth.sessionId,
        startDate,
        endDate
      }),
      this.fetchAssignments({
        schoolUrl: auth.schoolUrl,
        jwtToken: auth.jwtToken,
        sessionId: auth.sessionId
      })
    ]);

    return {
      auth: {
        ...auth,
        contextSchool: this.contextSchool
      },
      user: {
        displayName: auth.displayName || null,
        organizationName: auth.organizationName || null
      },
      calendar,
      assignments
    };
  }

  async loginAndFetchData({ email, password, schoolUrlOverride = null, contextSchool = null }) {
    if (!email || !password) {
      throw new Error("Email and password are required.");
    }

    this.debug("Starting loginAndFetchData");

    if (contextSchool) {
      this.contextSchool = contextSchool;
      this.debug("Using X-Context-School", { contextSchool });
    }

    const schoolUrl = await this.resolveSchoolUrl(email, password, schoolUrlOverride);
    if (!this.contextSchool) {
      this.contextSchool = schoolUrl;
      this.debug("Auto-set X-Context-School from school URL", { contextSchool: this.contextSchool });
    }

    const { sessionId } = await this.loginToSchool(schoolUrl, email, password);
    const user = await this.getCurrentUserSettings(schoolUrl, sessionId);

    const today = new Date();
    const end = new Date(today);
    end.setDate(end.getDate() + 14);

    const startDate = today.toISOString().slice(0, 10);
    const endDate = end.toISOString().slice(0, 10);

    const [calendar, assignments] = await Promise.all([
      this.fetchCalendar({
        schoolUrl,
        userId: user.userId,
        sessionId: user.sessionId,
        startDate,
        endDate
      }),
      this.fetchAssignments({
        schoolUrl,
        jwtToken: user.jwtToken,
        sessionId: user.sessionId
      })
    ]);

    this.debug("loginAndFetchData completed", {
      calendarCount: calendar.length,
      assignmentCount: assignments.length
    });

    return {
      auth: {
        schoolUrl,
        sessionId: user.sessionId,
        jwtToken: user.jwtToken,
        userId: user.userId,
        contextSchool: this.contextSchool,
        displayName: user.displayName,
        organizationName: user.organizationName
      },
      user: {
        displayName: user.displayName,
        organizationName: user.organizationName
      },
      calendar,
      assignments
    };
  }
}
