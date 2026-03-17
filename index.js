import express from "express";
import axios from "axios";
import * as cheerio from 'cheerio';
const app = express()

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

async function parseData(dataType, response) {
    if (dataType === "KPIS") {
        if (!response || !Array.isArray(response.items)) {
            return { json: { error: "Invalid KPIS response" }, status: 400 };
        }

        const parseItem = (item) => {
            const title = item?.fields?.title?.value || null;
            const html = item?.fields?.html?.value || '';
            const $ = cheerio.load(html);

            const rawValueText = $('.mis-htmlpanel-measure-value').first().text().trim();
            const numericValue = (() => {
                if (!rawValueText) return null;
                const cleaned = rawValueText.replace(/[^0-9\.\-]+/g, '');
                const n = parseFloat(cleaned);
                return Number.isNaN(n) ? null : n;
            })();

            const bars = [];
            $('.mis-htmlpanel-measure-barchart-chart').each((i, el) => {
                const label = $(el).find('.mis-htmlpanel-measure-barchart-chart-label').text().trim() || null;
                const barValEl = $(el).find('.mis-htmlpanel-measure-barchart-chart-bar-value').first();

                let barValueText = null;
                if (barValEl && barValEl.length) {
                    barValueText = barValEl.attr('title') || barValEl.text().trim();
                    if (typeof barValueText === 'string') barValueText = barValueText.trim();
                }

                if (!barValueText && label) {
                    const percentMatch = label.match(/(-?\d+(?:\.\d+)?)\s*%/);
                    if (percentMatch) {
                        barValueText = percentMatch[1] + "%";
                    } else {
                        const numMatch = label.match(/(-?\d+(?:\.\d+)?)/);
                        if (numMatch) barValueText = numMatch[1];
                    }
                }
                
                let finalValue = null;
                if (barValueText != null) {
                    const isPercent = /%$/.test(String(barValueText));
                    if (isPercent) finalValue = String(barValueText).trim();
                    else {
                        const cleaned = String(barValueText).replace(/[^0-9\.\-]+/g, '');
                        const n = parseFloat(cleaned);
                        finalValue = Number.isNaN(n) ? String(barValueText).trim() : n;
                    }
                }

                if (label || finalValue != null) bars.push({ label, value: finalValue });
            });

            return { title, rawValueText, value: numericValue, bars };
        };

        const parsed = {};
        response.items.forEach((it) => {
            const p = parseItem(it);
            const key = (p.title || '').toLowerCase();
            const sanitizePointsLabel = (txt) => {
                if (!txt) return txt;
                return String(txt).replace(/:\s*(-?\d+)\s*points?/ig, '').replace(/\s{2,}/g, ' ').trim();
            }

            if (key.includes('attendance')) parsed.attendance = p;
            else if (key.includes('behaviour') || key.includes('behavior')) {
                p.title = sanitizePointsLabel(p.title);
                if (Array.isArray(p.bars)) {
                    p.bars = p.bars.map(b => ({ ...b, label: sanitizePointsLabel(b.label) }));
                }
                parsed.behaviourPoints = p;
            } else if (key.includes('house')) {
                p.title = sanitizePointsLabel(p.title);
                if (Array.isArray(p.bars)) {
                    p.bars = p.bars.map(b => ({ ...b, label: sanitizePointsLabel(b.label) }));
                }
                parsed.housePoints = p;
            } else parsed[p.title || 'unknown'] = p;
        });

        return { json: parsed, status: 200 };
    } else if (dataType === "Dashboard") {
         if (!response || !Array.isArray(response.content)) {
            return { json: { error: "Invalid Dashboard response" }, status: 400 };
        }

        const UserData = response.content[0].content || null;

        if (UserData != null) {
            const name = UserData[0]?.props.title ? String(UserData[0].props.title).replace(/<[^>]*>/g, '').trim() : null;
            const UserPicture = UserData[0].props.picture || null
            const UserFlags = [];
            UserData[0].props.properties.forEach((prop) => {
                UserFlags.push({ name: prop.label, value: prop.value });
            });

            const lessonDataItems = UserData[1].content || [];
            const LessonData = [];

            lessonDataItems.forEach((item) => {
                const lessonStartTime = String(item.content).match(/\d{2}:\d{2}(?=\s*-\s*\d{2}:\d{2})/)?.[0] || null;
                const lessonEndTime = String(item.content).match(/(?<=\d{2}:\d{2}\s*-\s*)\d{2}:\d{2}/)?.[0] || null;

                const lessonDate = new Date(String(item.content).match(/[A-Z][a-z]{2},\s*\d{1,2}\s*[A-Z][a-z]{2}\s*\d{4}/)?.[0] || null).toISOString().split('T')[0] || null;

                let lessonSubject = String(item.content).match(/<b>\s*(.*?)\s*(?:&gt;)?\s*<\/b>/g)?.[0] || null;
                lessonSubject = lessonSubject ? lessonSubject.replace(/<\/?b>/g, '').trim() : null;

                const lessonRoom = String(item.content).match(/(?<=Room:\s*)[A-Z0-9]+/g)?.[0] || null;

                const lessonTeacher = String(item.content).match(/(?<=<\/div><div>)(?:Mrs?|Mr|Ms|Dr|Mx|Miss)\s+[^<]+(?=<\/div>)*/g)?.[0] || null;

                const lessonTitle = item.props?.title || null;

                const lesson = { [lessonTitle]: { startTime: lessonStartTime, endTime: lessonEndTime, date: lessonDate, subject: lessonSubject, room: lessonRoom, teacher: lessonTeacher } };

                LessonData.push(lesson);
            })

            function parseAssignment(assignment) {
                if (assignment.componentName == "Arbor.container.PropertyRow") {
                    const AssignmentDataURL = assignment.props?.eventListener.url || null;

                    const AssignmentTitle = String(assignment.props?.value).match(/(?<=<b>).*?(?=<\/b>)/g)?.[0] || null;
                    const AssignmentDueDate = new Date(String(assignment.props?.value).match(/(?<=\(Due\s).*?(?=\))/g)?.[0] || null).toISOString().split('T')[0] || null;

                    const AssignmentDescription = assignment.props?.description || null;

                    return { title: AssignmentTitle, url: AssignmentDataURL, dueDate: AssignmentDueDate, description: AssignmentDescription };
                } else {
                    return null
                }
            }

            const OverdueAssignmentsData = response.content[1]?.content[1] || [];
            const DueAssignmentsData = response.content[1]?.content[2] || [];
            const SubmittedAssignmentsData = response.content[1]?.content[3] || [];

            const OverdueAssignments = [];
            const DueAssignments = [];
            const SubmittedAssignments = [];

            if (OverdueAssignmentsData.content) {
                OverdueAssignmentsData.content.forEach((assignment) => {
                    const parsed = parseAssignment(assignment);
                    if (parsed) OverdueAssignments.push(parsed);
                })
            }

            if (DueAssignmentsData.content) {
                DueAssignmentsData.content.forEach((assignment) => {
                    const parsed = parseAssignment(assignment);
                    if (parsed) DueAssignments.push(parsed);
                })
            }

            if (SubmittedAssignmentsData.content) {
                SubmittedAssignmentsData.content.forEach((assignment) => {
                    const parsed = parseAssignment(assignment);
                    if (parsed) SubmittedAssignments.push(parsed);
                })
            }

            return { json: { UserData: { name, pictureUrl: UserPicture, flags: UserFlags, lessonTimes: LessonData }, Homework: { Overdue: OverdueAssignments, Due: DueAssignments, Submitted: SubmittedAssignments } }, status: 200 };
        }
    }

    else if (dataType === "Homework") {
        if (!response || !Array.isArray(response.content)) {
            return { json: { error: "Invalid Homework response" }, status: 400 };
        }

        const stripHtml = (value) => {
            if (value == null) return null;
            const asString = String(value);
            if (!asString.length) return null;
            const text = cheerio.load(`<div>${asString}</div>`).text().replace(/\s+/g, ' ').trim();
            return text || null;
        };

        const toSlug = (txt) => {
            if (!txt) return null;
            return String(txt).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, '_');
        };

        const parseBytes = (sizeText) => {
            if (!sizeText) return null;
            const match = String(sizeText).match(/(-?\d+(?:\.\d+)?)\s*(b|kb|mb|gb|tb)/i);
            if (!match) return null;

            const size = parseFloat(match[1]);
            if (Number.isNaN(size)) return null;

            const unit = match[2].toLowerCase();
            const multipliers = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4 };
            return Math.round(size * (multipliers[unit] || 1));
        };

        const allComponents = [];
        const walk = (node) => {
            if (!node) return;
            if (Array.isArray(node)) {
                node.forEach(walk);
                return;
            }

            if (typeof node === 'object') {
                if (node.componentName) allComponents.push(node);
                if (Array.isArray(node.content)) walk(node.content);
                if (node.props && typeof node.props === 'object') {
                    Object.values(node.props).forEach((propValue) => {
                        if (propValue && typeof propValue === 'object' && !Array.isArray(propValue)) {
                            walk(propValue);
                        }
                    });
                }
            }
        };

        walk(response.content);

        const sectionComponents = allComponents.filter((component) => component.componentName === 'Arbor.container.Section');
        const sections = sectionComponents.map((section) => {
            const title = section?.props?.title || null;
            const sectionRows = Array.isArray(section?.content)
                ? section.content.filter((row) => row?.componentName === 'Arbor.container.PropertyRow')
                : [];

            const fields = sectionRows.map((row) => {
                const label = row?.props?.fieldLabel || null;
                const rawValue = row?.props?.value ?? null;
                const valueHtml = typeof rawValue === 'string' ? rawValue : null;
                const valueText = stripHtml(rawValue);
                const url = row?.props?.url || row?.props?.eventListener?.url || null;
                return { label, valueText, valueHtml, url };
            });

            return { title, fields };
        });

        const assignmentSection = sections.find((section) =>
            Array.isArray(section.fields) && section.fields.some((field) => {
                const key = (field.label || '').toLowerCase();
                return ['title', 'due', 'course', 'marking', 'status', 'submission type'].includes(key);
            })
        ) || null;

        const instructionsSection = sections.find((section) =>
            (section?.title || '').toLowerCase().includes('instruction')
        ) || null;

        const fieldMap = {};
        if (assignmentSection?.fields) {
            assignmentSection.fields.forEach((field) => {
                const slug = toSlug(field.label);
                if (slug) fieldMap[slug] = field;
            });
        }

        const assignment = {
            title: fieldMap.title?.valueText || assignmentSection?.title || null,
            due: fieldMap.due?.valueText || null,
            course: fieldMap.course?.valueText || null,
            courseUrl: fieldMap.course?.url || null,
            marking: fieldMap.marking?.valueText || null,
            status: fieldMap.status?.valueText || null,
            submissionType: fieldMap.submission_type?.valueText || null
        };

        const attachmentsField = instructionsSection?.fields?.find((field) =>
            (field?.label || '').toLowerCase().includes('attachment')
        ) || null;

        const attachments = [];
        if (attachmentsField?.valueHtml) {
            const $ = cheerio.load(`<div>${attachmentsField.valueHtml}</div>`);
            $('a').each((i, anchor) => {
                const $anchor = $(anchor);
                const name = $anchor.text().trim() || null;
                const url = $anchor.attr('href') || null;
                const parentText = $anchor.parent().text().replace(/\s+/g, ' ').trim();
                const sizeTextMatch = parentText.match(/\(([^)]+)\)\s*$/);
                const sizeText = sizeTextMatch ? sizeTextMatch[1].trim() : null;

                attachments.push({
                    name,
                    url,
                    sizeText,
                    sizeBytes: parseBytes(sizeText)
                });
            });
        }

        const instructionsField = instructionsSection?.fields?.find((field) =>
            (field?.label || '').toLowerCase().includes('instruction')
        ) || null;

        const hiddenSchoolwork = allComponents.find((component) => component.componentName === 'Arbor.ExtNative.Hidden' && component?.props?.name === 'student_schoolwork');

        const fileWidget = allComponents.find((component) => component.componentName === 'Arbor.widget.Attachments') || null;
        const submitButton = allComponents.find((component) => component.componentName === 'Arbor.button.FormAction' && String(component?.props?.text || '').toLowerCase().includes('submitted')) || null;

        return {
            json: {
                assignment,
                studentInstructions: {
                    text: instructionsField?.valueText || null,
                    html: instructionsField?.valueHtml || null,
                    attachments
                },
                submission: {
                    studentSchoolwork: hiddenSchoolwork?.props?.value || null,
                    fileActions: {
                        readAction: fileWidget?.props?.readAction || fileWidget?.props?.configs?.readAction || null,
                        createAction: fileWidget?.props?.createAction || fileWidget?.props?.configs?.createAction || null,
                        deleteAction: fileWidget?.props?.deleteAction || fileWidget?.props?.configs?.deleteAction || null,
                        downloadAction: fileWidget?.props?.downloadAction || fileWidget?.props?.configs?.downloadAction || null
                    },
                    submitAction: submitButton?.props?.currentAction || null,
                    submitButtonText: submitButton?.props?.text || null
                },
                sections
            },
            status: 200
        };
    }

    else if (dataType === "Calendar") {
        const getValue = (resp) => {
            if (!resp) return null;
            if (Array.isArray(resp.items) && resp.items[0]?.fields?.response?.value) return resp.items[0].fields.response.value;
            if (resp?.fields?.response?.value) return resp.fields.response.value;
            if (resp?.value) return resp.value;
            if (resp?.content) return resp.content;
            return null;
        }

        const value = getValue(response);
        if (!value) return { json: { error: 'Invalid Calendar response' }, status: 400 };

        const currentView = value.currentView || null;
        const pages = Array.isArray(value.pages) ? value.pages : [];

        const parsedPages = pages.map((page) => {
            const title = page?.title ? String(page.title).replace(/<[^>]*>/g, '').trim() : null;

            const html = page?.html || page?.content || '';
            const $ = cheerio.load(html || '');

            const events = [];
            $('.mis-cal-event').each((i, el) => {
                const $el = $(el);
                const eventId = $el.attr('data-eventid') || null;
                const ajaxLink = $el.attr('ajax-link') || $el.attr('data-ajax-link') || null;
                const timeText = $el.find('.mis-cal-event-time span').first().text().trim() || $el.find('.mis-cal-event-time').text().trim() || null;

                let startTime = null;
                let endTime = null;

                if (timeText) {
                    const m = timeText.match(/(\d{1,2}:\d{2})\s*[-–—]\s*(\d{1,2}:\d{2})/);
                    if (m) { startTime = m[1]; endTime = m[2]; }
                }

                const titleText = $el.find('b.title').first().text().trim() || $el.find('.title').first().text().trim() || null;
                    let dateAttr = null;
                    const td = $el.closest('td,th');
                    if (td && td.length) {
                        dateAttr = td.attr('data-date') || td.attr('data-datetime') || null;
                        if (!dateAttr) {
                            const siblings = td.parent().children('td,th');
                            const tdIndex = siblings.index(td);
                            const table = $el.closest('table');
                            const headerCell = table.find('thead tr').first().children('td,th').eq(tdIndex);
                            if (headerCell && headerCell.length) {
                                dateAttr = headerCell.attr('data-date') || headerCell.attr('data-datetime') || null;
                            }
                        }
                    }

                    if (!dateAttr) {
                        const anyHeader = $el.closest('table').find('.mis-calendar-date').first();
                        dateAttr = anyHeader.attr('data-date') || anyHeader.attr('data-datetime') || null;
                    }

                    events.push({ eventId, title: titleText, startTime, endTime, date: dateAttr, ajaxLink });
            });

            return { title, events };
        });

        return { json: { calendar: { currentView, pages: parsedPages } }, status: 200 };
    }

    return { json: { error: 'Unsupported dataType' }, status: 400 };
}

async function getDashboardData(sessionId, schoolUrl, jwtToken) {
    if (!sessionId || !schoolUrl || !jwtToken) {
        return { json: { error: "Missing sessionId Or schoolUrl Or jwtToken" }, status: 400 };
    }

    try {
        const response = await axios.post(`${schoolUrl}/students/home-ui/dashboard`, {
                
            },
            {
                headers: {
                    'X-Requested-With': 'XMLHttpRequest',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
                    'Cookie': `mis=${sessionId}`,
                    'authorization': `Bearer ${jwtToken}`
                },
            }
        );

        if (response.data.type == "page") {
            const parsedData = await parseData("Dashboard", response.data)
            if (parsedData.status == 200) {
                return { json: { response: parsedData.json }, status: 200 }; 
            } else {
                return { json: { error: "There has been an error parsing the Dashboard data", error: parsedData.json }, status: 500 };
            }
        } else {
            return { json: { error: "There has been an error sending a request - Success Not True" }, status: 500 };
        }
    } catch (error) {
        console.log(error);
        return { json: { error: "There has been an error sending a request", errorMessage: error }, status: 500 };
    }
}

async function getHomeworkData(sessionId, schoolUrl, jwtToken, homeworkId) {
    if (!sessionId || !schoolUrl || !jwtToken || !homeworkId) {
        return { json: { error: "Missing sessionId Or schoolUrl Or jwtToken Or homeworkId" }, status: 400 };
    }

    try {
        const response = await axios.post(`${schoolUrl}/students/schoolwork-ui/overview/schoolwork-id/${String(homeworkId)}?format=javascript`, {
                
            },
            {
                headers: {
                    'X-Requested-With': 'XMLHttpRequest',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
                    'Cookie': `mis=${sessionId}`,
                    'authorization': `Bearer ${jwtToken}`
                },
            }
        );

        if (response.data.type == "page") {
            const parsedData = await parseData("Homework", response.data)
            if (parsedData.status == 200) {
                return { json: { response: parsedData.json }, status: 200 }; 
            } else {
                return { json: { error: "There has been an error parsing the Homework data", error: parsedData.json }, status: 500 };
            }
        } else {
            return { json: { error: "There has been an error sending a request - Success Not True" }, status: 500 };
        }
    } catch (error) {
        console.log(error);
        return { json: { error: "There has been an error sending a request", errorMessage: error }, status: 500 };
    }
}

async function getCalendarData(sessionId, schoolUrl, userId, startDate, endDate) {
    if (!sessionId || !schoolUrl || !userId) {
        return { json: { error: "Missing sessionId Or schoolUrl Or userId" }, status: 400 };
    }

    try {
        const response = await axios.post(`${schoolUrl}/calendar-entry/list-static/format/json/`, {
                "action_params": {
                    "view": "multiday",
                    "startDate": startDate,
                    "endDate": endDate,
                    "filters": [
                    {
                        "field_name": "object",
                        "value": {
                        "_objectTypeId": 1,
                        "_objectId": userId
                        }
                    }
                    ]
                }
            },
            {
                headers: {
                    'X-Requested-With': 'XMLHttpRequest',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
                    'Cookie': `mis=${sessionId}`,
                },
            }
        );

        if (response.data.success == true) {
            const parsedData = await parseData("Calendar", response.data)
            if (parsedData.status == 200) {
                return { json: { response: parsedData.json }, status: 200 }; 
            } else {
                return { json: { error: "There has been an error parsing the Calendar data", error: parsedData.json }, status: 500 };
            }
        } else {
            return { json: { error: "There has been an error sending a request - Success Not True" }, status: 500 };
        }
    } catch (error) {
        console.log(error);
        return { json: { error: "There has been an error sending a request", errorMessage: error }, status: 500 };
    }
}

async function getKPISdata(sessionId, schoolUrl, userId) {
    if (!sessionId || !schoolUrl || !userId) {
        return { json: { error: "Missing sessionId Or schoolUrl Or userId" }, status: 400 };
    }

    try {
        const response = await axios.post(`${schoolUrl}/students/student/kpis/${userId}`, {
                
            },
            {
                headers: {
                    'X-Requested-With': 'XMLHttpRequest',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
                    'Cookie': `mis=${sessionId}`
                },
            }
        );

        if (response.data.success == true) {
            const parsedData = await parseData("KPIS", response.data)
            if (parsedData.status == 200) {
                return { json: { response: parsedData.json }, status: 200 }; 
            } else {
                return { json: { error: "There has been an error parsing the KPIS data", error: parsedData.json }, status: 500 };
            }
        } else {
            return { json: { error: "There has been an error sending a request - Success Not True" }, status: 500 };
        }
    } catch (error) {
        console.log(error);
        return { json: { error: "There has been an error sending a request", errorMessage: error }, status: 500 };
    }
}

async function getNotifications(sessionId, schoolUrl) {
    if (!sessionId || !schoolUrl) {
        return { json: { error: "Missing sessionId Or schoolUrl" }, status: 400 };
    }

    try {
        const response = await axios.post(`${schoolUrl}/user-notification/get-notifications/format/json/`, {
                
            },
            {
                headers: {
                    'X-Requested-With': 'XMLHttpRequest',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
                    'Cookie': `mis=${sessionId}`
                },
            }
        );

        if (response.data.success == true) {
            return { json: { response: response.data }, status: 200 }; 
        } else {
            return { json: { error: "There has been an error sending a request - Success Not True" }, status: 500 };
        }
    } catch (error) {
        console.log(error);
        return { json: { error: "There has been an error sending a request", errorMessage: error }, status: 500 };
    }
}

async function getWidgetCalendarData(sessionId, schoolUrl, userId) {
    if (!sessionId || !schoolUrl || !userId) {
        return { json: { error: "Missing sessionId Or schoolUrl Or userId" }, status: 400 };
    }

    try {
        const response = await axios.post(`${schoolUrl}/students/widget-data/get-calendar-data/student-id/${userId}/`, {
                
            },
            {
                headers: {
                    'X-Requested-With': 'XMLHttpRequest',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
                    'Cookie': `mis=${sessionId}`
                },
            }
        );

        if (response.data.success == true) {
            return { json: { response: response.data }, status: 200 }; 
        } else {
            return { json: { error: "There has been an error sending a request - Success Not True" }, status: 500 };
        }
    } catch (error) {
        console.log(error);
        return { json: { error: "There has been an error sending a request", errorMessage: error }, status: 500 };
    }
}

async function loginToSchool(schoolUrl, email, password) {
    if (!schoolUrl || !email || !password) {
        return { json: { error: "Missing User Email Or Password" }, status: 400 };
    }

    try {
        const response = await axios.post(`${schoolUrl}/auth/login`, {
                items: [{ 
                    username: email,
                    password: password 
                }]
            },
            {
                headers: {
                    'X-Requested-With': 'XMLHttpRequest',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
                },
            }
        );

        if (response.data.success == true) {
            return { json: { response: response.data, sessionId: response.data.items[0].session_id }, status: 200 }; 
        } else {
            return { json: { error: "There has been an error sending a request - Success Not True" }, status: 500 };
        }
    } catch (error) {
        console.log(error);
        return { json: { error: "There has been an error sending a request", errorMessage: error }, status: 500 };
    }
}

async function getCurrentUserSettings(sessionId, schoolUrl) {
    if (!sessionId) {
        return { json: { error: "Missing sessionId" }, status: 400 };
    }

    try {
        const response = await axios.post(`${schoolUrl}/auth/current-user-settings/format/json`,{
                from: "session.initialiseSession"
            },
            {
                headers: {
                    'X-Requested-With': 'XMLHttpRequest',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
                    'Cookie': `mis=${sessionId}`
                },
            }
        );

        if (response.data.success == true) {
            return { json: { data: response.data }, status: 200 }; 
        } else {
            return { json: { error: "There has been an error sending a request" }, status: 500 };
        }
    } catch (error) {
        console.log(error);
        return { json: { error: "There has been an error sending a request", errorMessage: error }, status: 500 };
    }
}

app.get("/", (req, res) => {
    res.send("Simple Wrapper For The Arbor Student API")
})

app.post("/arbor/login", async (req, res) => {
    const body = req.body

    if (body.email && body.password) {
        await axios.post('https://login.arbor.sc/applications/search-by-email', {
            email: body.email,
            password: body.password
        },
            {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
                    'Accept': 'application/json, text/plain, */*',
                    'Accept-Language': 'en-US,en;q=0.9',
                    'Accept-Encoding': 'gzip, deflate, br',
                    'X-Requested-With': 'XMLHttpRequest',
                    'Origin': 'https://login.arbor.sc',
                    'Referer': 'https://login.arbor.sc',
                    'Sec-Fetch-Dest': 'empty',
                    'Sec-Fetch-Mode': 'cors',
                    'Sec-Fetch-Site': 'same-origin',
                }
            }
        )
        .then(async function (response) {
            const schoolURL = response.data.payload[0].sisUrl

             const login = await loginToSchool(schoolURL, body.email, body.password)
            if (login.status == 200) {
                const currentUserSettings = await getCurrentUserSettings(login.json.sessionId, schoolURL)
                if (currentUserSettings.status == 200) {
                    const userData = currentUserSettings.json.data?.items[0]
                    return res.status(200).json({ success: true, loggedInUserName: userData.display_name, userData: { userId: userData.userId, jwtToken: userData.jwt, userType: userData.user_type, organizationName: userData.organizationName, schoolUrl: schoolURL, sessionId: userData.session_id }})
                } else {
                    return res.status(login.status).json({error: "There has been an error sending a request", errorMessage: login.error})
                }
            } else {
                return res.status(login.status).json({error: "There has been an error sending a request", errorMessage: login.error})
            }
        })
        .catch(async function (error) {
            console.log(error)
            if (error.response.data.includes("This request has been blocked by Arbor's firewalls")) {
                if (req.query.schoolUrl) {
                    const schoolURL = req.query.schoolUrl
                    const login = await loginToSchool(schoolURL, body.email, body.password)
                    if (login.status == 200) {
                        const currentUserSettings = await getCurrentUserSettings(login.json.sessionId, schoolURL)
                        if (currentUserSettings.status == 200) {
                            const userData = currentUserSettings.json.data?.items[0]
                            return res.status(200).json({ success: true, loggedInUserName: userData.display_name, userData: { userId: userData.userId, jwtToken: userData.jwt, userType: userData.user_type, organizationName: userData.organizationName, schoolUrl: schoolURL, sessionId: userData.session_id }})
                        } else {
                            return res.status(login.status).json({error: "There has been an error sending a request", errorMessage: login.json})
                        }
                    } else {
                        return res.status(login.status).json({error: "There has been an error sending a request", errorMessage: login.json})
                    }
                } else {
                    return res.status(500).json({error: "There has been an error sending a request - To fix this you can include a 'schoolUrl' query to this URL containing the arbor URL of the school being connected to.", errorMessage: error})
                }
            } else {
                return res.status(500).json({error: "There has been an error sending a request", errorMessage: error})
            }
        })
    } else {
        return res.status(400).json({error: "Missing User Email Or Password"})
    }
})

app.get("/arbor/notifications", async (req, res) => {
    const body = req.body

    if (body.schoolUrl && body.sessionId) {
        const notifications = await getNotifications(body.sessionId, body.schoolUrl)
        if (notifications.status == 200) {
            return res.status(200).json({ success: true, data: notifications.json.response })
        } else {
            return res.status(notifications.status).json({error: "There has been an error sending a request", errorMessage: notifications.json})
        }
    } else {
        return res.status(400).json({error: "Missing schoolUrl Or sessionId"})
    }
})

app.get("/arbor/get-calendar-data-widget", async (req, res) => {
    const body = req.body

    if (body.schoolUrl && body.sessionId && body.userId) {
        const calendarData = await getWidgetCalendarData(body.sessionId, body.schoolUrl, body.userId)
        if (calendarData.status == 200) {
            return res.status(200).json({ success: true, data: calendarData.json.response })
        } else {
            return res.status(calendarData.status).json({error: "There has been an error sending a request", errorMessage: calendarData.json})
        }
    } else {
        return res.status(400).json({error: "Missing schoolUrl Or sessionId Or userId"})
    }
})

app.get("/arbor/kpis", async (req, res) => {
    const body = req.body

    if (body.schoolUrl && body.sessionId && body.userId) {
        const kpisData = await getKPISdata(body.sessionId, body.schoolUrl, body.userId)
        if (kpisData.status == 200) {
            return res.status(200).json({ success: true, data: kpisData.json.response })
        } else {
            return res.status(kpisData.status).json({error: "There has been an error sending a request", errorMessage: kpisData.json})
        }
    } else {
        return res.status(400).json({error: "Missing schoolUrl Or sessionId Or userId"})
    }
})

app.get("/arbor/dashboard", async (req, res) => {
    const body = req.body

    if (body.schoolUrl && body.sessionId && body.jwtToken) {
        const dashboardData = await getDashboardData(body.sessionId, body.schoolUrl, body.jwtToken)
        if (dashboardData.status == 200) {
            return res.status(200).json({ success: true, data: dashboardData.json.response })
        } else {
            return res.status(dashboardData.status).json({error: "There has been an error sending a request", errorMessage: dashboardData.json})
        }
    } else {
        return res.status(400).json({error: "Missing schoolUrl Or sessionId Or jwtToken"})
    }
})

app.get("/arbor/homework", async (req, res) => {
    const body = req.body

    if (body.schoolUrl && body.sessionId && body.jwtToken && body.homeworkId) {
        const homeworkData = await getHomeworkData(body.sessionId, body.schoolUrl, body.jwtToken, body.homeworkId)
        if (homeworkData.status == 200) {
            return res.status(200).json({ success: true, data: homeworkData.json.response })
        } else {
            return res.status(homeworkData.status).json({error: "There has been an error sending a request", errorMessage: homeworkData.json})
        }
    } else {
        return res.status(400).json({error: "Missing schoolUrl Or sessionId Or jwtToken Or homeworkId"})
    }
})

app.get("/arbor/calendar", async (req, res) => {
    const body = req.body

    if (body.schoolUrl && body.sessionId && body.userId && body.startDate && body.endDate) {
        const calendarData = await getCalendarData(body.sessionId, body.schoolUrl, body.userId, body.startDate, body.endDate)
        if (calendarData.status == 200) {
            return res.status(200).json({ success: true, data: calendarData.json.response })
        } else {
            return res.status(calendarData.status).json({error: "There has been an error sending a request", errorMessage: calendarData.json})
        }
    } else {
        return res.status(400).json({error: "Missing schoolUrl Or sessionId Or userId Or startDate Or endDate"})
    }
})

app.listen(5000, () => {
    console.log("Server Started on port 5000")
})