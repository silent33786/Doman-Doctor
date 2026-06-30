const playwright = require('playwright-core');
const { AdsPowerClient, KameleoClient, HTTPClient } = require('./api-clients');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function calculateBezierPoint(p0, p1, p2, p3, t) {
    const x = Math.pow(1 - t, 3) * p0[0] + 3 * Math.pow(1 - t, 2) * t * p1[0] + 3 * (1 - t) * Math.pow(t, 2) * p2[0] + Math.pow(t, 3) * p3[0];
    const y = Math.pow(1 - t, 3) * p0[1] + 3 * Math.pow(1 - t, 2) * t * p1[1] + 3 * (1 - t) * Math.pow(t, 2) * p2[1] + Math.pow(t, 3) * p3[1];
    return [Math.round(x), Math.round(y)];
}

function generateBezierPath(start, end, steps = 30) {
    const p0 = start;
    const p3 = end;
    const dist = Math.hypot(end[0] - start[0], end[1] - start[1]);
    const offset = dist * 0.15;
    
    const p1_x = start[0] + (end[0] - start[0]) * 0.3 + (Math.random() * 2 - 1) * offset;
    const p1_y = start[1] + (end[1] - start[1]) * 0.3 + (Math.random() * 2 - 1) * offset;
    const p2_x = start[0] + (end[0] - start[0]) * 0.7 + (Math.random() * 2 - 1) * offset;
    const p2_y = start[1] + (end[1] - start[1]) * 0.7 + (Math.random() * 2 - 1) * offset;
    
    const p1 = [p1_x, p1_y];
    const p2 = [p2_x, p2_y];
    
    const path = [];
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const t_smooth = 3 * Math.pow(t, 2) - 2 * Math.pow(t, 3);
        path.push(calculateBezierPoint(p0, p1, p2, p3, t_smooth));
    }
    return path;
}

async function humanMouseMove(page, start, end, steps = 20) {
    try {
        const path = generateBezierPath(start, end, steps);
        for (const [x, y] of path) {
            await page.mouse.move(x, y);
            await sleep(Math.random() * 8 + 4); // 4ms to 12ms
        }
    } catch (e) {
        console.error(`Error during human mouse move: ${e.message}`);
    }
}

async function humanScroll(page, logger) {
    try {
        const scrollDirection = Math.random() < 0.85 ? 1 : -1;
        const steps = Math.floor(Math.random() * 3) + 2; // 2 to 4 segments
        logger(`Simulating smooth scroll (${scrollDirection > 0 ? 'down' : 'up'}, ${steps} segments)...`);
        
        for (let i = 0; i < steps; i++) {
            const scrollAmt = (Math.floor(Math.random() * 250) + 150) * scrollDirection;
            const duration = Math.floor(Math.random() * 400) + 400; // 400ms to 800ms
            
            await page.evaluate(async ([amount, dur]) => {
                await new Promise((resolve) => {
                    const scrollSteps = 15;
                    const stepAmt = amount / scrollSteps;
                    const stepDelay = dur / scrollSteps;
                    let currentStep = 0;
                    const timer = setInterval(() => {
                        window.scrollBy(0, stepAmt);
                        currentStep++;
                        if (currentStep >= scrollSteps) {
                            clearInterval(timer);
                            resolve();
                        }
                    }, stepDelay);
                });
            }, [scrollAmt, duration]);
            await sleep(Math.random() * 1500 + 1000); // 1.0s to 2.5s
        }
    } catch (e) {
        logger(`Scroll failed: ${e.message}`);
    }
}

async function validatePageContent(page, logger) {
    try {
        const body = await page.$("body");
        if (!body) {
            logger("[WARNING] Body element not found on page.");
            return false;
        }

        const title = ((await page.title()) || "").toLowerCase();
        const visibleText = (await body.innerText()) || "";
        const lowerBody = visibleText.toLowerCase();

        const errKeywords = [
            "dns_probe_finished", "site can't be reached", "connection refused",
            "internal server error", "error 404", "404 not found", "cannot get",
            "site can’t be reached", "connection timed out", "err_connection_refused",
            "err_name_not_resolved", "webpage not available"
        ];
        for (const err of errKeywords) {
            if (lowerBody.includes(err) || title.includes(err)) {
                logger(`[WARNING] Error page detected: ${err}`);
                return false;
            }
        }

        const indicators = {
            links: 0,
            navigation: 0,
            articles: 0,
            buttons: 0,
            text_blocks: 0,
            interactive: 0
        };

        const links = await page.$$("a");
        for (const el of links) {
            try {
                if (await el.isVisible()) {
                    indicators.links++;
                    if (indicators.links >= 5) break;
                }
            } catch (e) {}
        }

        const navs = await page.$$("nav, header, [role='navigation']");
        for (const el of navs) {
            try {
                if (await el.isVisible()) {
                    indicators.navigation++;
                    if (indicators.navigation >= 2) break;
                }
            } catch (e) {}
        }

        const articles = await page.$$("article, section, .post, .article");
        for (const el of articles) {
            try {
                if (await el.isVisible()) {
                    indicators.articles++;
                    if (indicators.articles >= 2) break;
                }
            } catch (e) {}
        }

        const buttons = await page.$$("button, input[type='button'], input[type='submit']");
        for (const el of buttons) {
            try {
                if (await el.isVisible()) {
                    indicators.buttons++;
                    if (indicators.buttons >= 3) break;
                }
            } catch (e) {}
        }

        const textBlocks = await page.$$("p, li, h1, h2, h3");
        for (const el of textBlocks) {
            try {
                if (await el.isVisible()) {
                    indicators.text_blocks++;
                    if (indicators.text_blocks >= 5) break;
                }
            } catch (e) {}
        }

        const interactives = await page.$$("input, select, textarea");
        for (const el of interactives) {
            try {
                if (await el.isVisible()) {
                    indicators.interactive++;
                    if (indicators.interactive >= 3) break;
                }
            } catch (e) {}
        }

        const totalIndicators = Object.values(indicators).reduce((sum, val) => sum + val, 0);
        logger(`Detected content indicators: ${JSON.stringify(indicators)} (Total: ${totalIndicators})`);

        if (totalIndicators >= 3 || visibleText.trim().length > 50) {
            logger("[SUCCESS] Meaningful content detected successfully.");
            return true;
        }

        logger("[WARNING] Insufficient content indicators detected on page.");
        return false;
    } catch (e) {
        logger(`[WARNING] Error checking page content: ${e.message}`);
        return false;
    }
}

async function checkContentWithRefresh(page, logger) {
    for (let attempt = 0; attempt <= 3; attempt++) {
        if (attempt > 0) {
            logger(`Content not detected. Refreshing page (Attempt ${attempt}/3)...`);
            try {
                await page.reload({ waitUntil: "load", timeout: 30000 });
                logger("Page refresh triggered.");
            } catch (e) {
                logger(`[WARNING] Page reload failed/timed out: ${e.message}`);
            }
            await sleep(3000);
        }
        if (await validatePageContent(page, logger)) {
            return true;
        }
    }
    logger("[ERROR] Meaningful page content not detected after 3 refresh attempts.");
    return false;
}

async function simulateHumanEngagement(page, durationSec, logger) {
    logger(`Starting human engagement simulation for ${durationSec} seconds...`);
    const startTime = Date.now();
    let currX = 300;
    let currY = 300;

    while ((Date.now() - startTime) / 1000 < durationSec) {
        if ((Date.now() - startTime) / 1000 >= durationSec) {
            break;
        }

        try {
            // 1. 25% chance to scroll
            if (Math.random() < 0.25) {
                await humanScroll(page, logger);
                await sleep(Math.random() * 1500 + 1000);
                continue;
            }

            // 2. Pick a random element to hover
            const selectors = ["a", "button", "h1", "h2", "h3", "p", "img"];
            selectors.sort(() => Math.random() - 0.5);

            let targetEl = null;
            let targetBox = null;

            for (const selector of selectors) {
                const elements = await page.$$(selector);
                if (elements.length > 0) {
                    const visibleElements = [];
                    for (const el of elements) {
                        try {
                            if (await el.isVisible()) {
                                const box = await el.boundingBox();
                                if (box && box.width > 2 && box.height > 2) {
                                    visibleElements.push({ el, box });
                                }
                            }
                        } catch (e) {}
                    }
                    if (visibleElements.length > 0) {
                        const choice = visibleElements[Math.floor(Math.random() * visibleElements.length)];
                        targetEl = choice.el;
                        targetBox = choice.box;
                        break;
                    }
                }
            }

            if (targetEl && targetBox) {
                let tx = Math.round(targetBox.x + targetBox.width / 2);
                let ty = Math.round(targetBox.y + targetBox.height / 2);

                tx = Math.max(10, Math.min(tx, 1200));
                ty = Math.max(10, Math.min(ty, 750));

                const steps = Math.floor(Math.random() * 20) + 15; // 15 to 35 steps
                await humanMouseMove(page, [currX, currY], [tx, ty], steps);
                currX = tx;
                currY = ty;

                try {
                    await targetEl.hover({ force: true, timeout: 2000 });
                    const tag = await targetEl.evaluate(el => el.tagName);
                    logger(`Hovered over <${tag.toLowerCase()}> element.`);
                } catch (e) {}

                await sleep(Math.random() * 2500 + 1500); // 1.5s to 4.0s
            } else {
                // Idle wiggle
                let tx = currX + Math.floor(Math.random() * 100) - 50;
                let ty = currY + Math.floor(Math.random() * 100) - 50;
                tx = Math.max(10, Math.min(tx, 1200));
                ty = Math.max(10, Math.min(ty, 750));

                const steps = Math.floor(Math.random() * 10) + 10;
                await humanMouseMove(page, [currX, currY], [tx, ty], steps);
                currX = tx;
                currY = ty;
                await sleep(Math.random() * 2000 + 1000); // 1.0s to 3.0s
            }
        } catch (e) {
            logger(`[WARNING] Error during interaction: ${e.message}`);
            await sleep(1000);
        }
    }
    logger("Completed human engagement simulation.");
}async function dismissCookiesAndConsent(page, logger) {
    try {
        const cookieTerms = [
            "accept cookies", "accept all cookies", "agree & close", "allow all cookies", 
            "accept all", "agree and accept", "allow cookies", "i accept", "i agree", 
            "cookies accept", "cookies consent", "consent cookies", "accept and continue",
            "consent accept", "close & accept", "accept & close", "understand", "got it"
        ];
        
        const buttons = await page.$$("button, input[type='button'], a, [role='button']");
        for (const btn of buttons) {
            try {
                if (!(await btn.isVisible())) continue;
                const text = ((await btn.textContent()) || "").toLowerCase().trim();
                const id = ((await btn.getAttribute("id")) || "").toLowerCase();
                const cls = ((await btn.getAttribute("class")) || "").toLowerCase();
                
                const matchesText = cookieTerms.some(term => text === term || text.includes(term));
                const matchesIdOrCls = id.includes("cookie") || cls.includes("cookie") || id.includes("consent") || cls.includes("consent");
                
                if (matchesText || (matchesIdOrCls && (text.includes("accept") || text.includes("allow") || text.includes("agree") || text.includes("ok") || text.includes("close") || text.includes("yes")))) {
                    logger(`[Cookie Consent] Found cookie/consent element: "${text}" (id: ${id}, class: ${cls}). Clicking it...`);
                    await btn.click({ force: true, timeout: 3000 });
                    await sleep(1000);
                    return;
                }
            } catch (inner) {}
        }
    } catch (e) {
        logger(`[Cookie Consent Check Warning] ${e.message}`);
    }
}async function fillFormIfPresent(page, logger) {
    try {
        // Dismiss cookies / overlays first
        await dismissCookiesAndConsent(page, logger);

        // Dynamically import faker to avoid require() ESM error in CommonJS main process
        const { faker } = await import('@faker-js/faker');
        
        const frames = page.frames();
        let filledAny = false;
        
        for (const frame of frames) {
            try {
                // Find visible inputs, textareas, and selects (except buttons/submit/checkbox/radio)
                const inputs = await frame.$$("input:not([type='hidden']):not([type='submit']):not([type='button']):not([type='checkbox']):not([type='radio']), textarea, select");
                
                // Find visible checkboxes & radios
                const checkboxes = await frame.$$("input[type='checkbox']");
                const radios = await frame.$$("input[type='radio']");
                
                if (inputs.length === 0 && checkboxes.length === 0 && radios.length === 0) {
                    continue;
                }
                
                logger(`[Form Traversal] Found ${inputs.length} inputs, ${checkboxes.length} checkboxes, ${radios.length} radios in frame (URL: ${frame.url()})`);

                // Generate consistent USA identity details
                const firstName = faker.person.firstName();
                const lastName = faker.person.lastName();
                const fullName = `${firstName} ${lastName}`;
                
                const providers = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com'];
                const provider = providers[Math.floor(Math.random() * providers.length)];
                const username = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${faker.number.int({ min: 10, max: 99 })}`.replace(/[^a-z0-9]/g, '');
                const email = `${username}@${provider}`;
                
                const areaCodes = ['201', '212', '310', '415', '602', '702', '312', '206', '305', '713', '617', '202'];
                const randomArea = areaCodes[Math.floor(Math.random() * areaCodes.length)];
                const phone = `${randomArea}-${faker.number.int({ min: 200, max: 999 })}-${faker.number.int({ min: 1000, max: 9999 })}`;
                
                const realMessages = [
                    "Hi, I was looking at your website and wanted to inquire about your services. Could you please send me more details?",
                    "Hello, I am interested in scheduling a consultation regarding your business solutions. Please contact me at your convenience.",
                    "Hi there, I would like to learn more about the pricing options and customized plans you offer. Thanks!",
                    "Hello, could you please contact me regarding a quote for your services? Hope to hear from you soon."
                ];
                const message = realMessages[Math.floor(Math.random() * realMessages.length)];
                
                let frameFilledAny = false;
                if (inputs.length > 0) {
                    for (const input of inputs) {
                        try {
                            if (!(await input.isVisible())) continue;
                            
                            const name = ((await input.getAttribute("name")) || "").toLowerCase();
                            const id = ((await input.getAttribute("id")) || "").toLowerCase();
                            const placeholder = ((await input.getAttribute("placeholder")) || "").toLowerCase();
                            const type = ((await input.getAttribute("type")) || "").toLowerCase();
                            const tagName = (await input.evaluate(el => el.tagName)).toLowerCase();
                            
                            if (tagName === "select") {
                                const options = await input.$$("option");
                                if (options.length > 1) {
                                    const randIdx = Math.floor(Math.random() * (options.length - 1)) + 1;
                                    const val = await options[randIdx].getAttribute("value");
                                    if (val) {
                                        await input.selectOption(val);
                                        frameFilledAny = true;
                                        filledAny = true;
                                    }
                                }
                                continue;
                            }
                            
                            let valueToFill = "";
                            if (type === "email" || name.includes("email") || id.includes("email")) {
                                valueToFill = email;
                            } else if (name.includes("first") || id.includes("first")) {
                                valueToFill = firstName;
                            } else if (name.includes("last") || id.includes("last")) {
                                valueToFill = lastName;
                            } else if (name.includes("name") || id.includes("name") || placeholder.includes("name")) {
                                valueToFill = fullName;
                            } else if (type === "tel" || name.includes("phone") || id.includes("phone") || name.includes("tel") || id.includes("tel") || placeholder.includes("phone")) {
                                valueToFill = phone;
                            } else if (name.includes("zip") || id.includes("zip") || placeholder.includes("zip") || name.includes("post") || id.includes("post")) {
                                const zipCodes = ['10001', '90210', '60601', '30301', '77001', '98101', '33101'];
                                valueToFill = zipCodes[Math.floor(Math.random() * zipCodes.length)];
                            } else if (name.includes("city") || id.includes("city") || placeholder.includes("city")) {
                                const cities = ['New York', 'Los Angeles', 'Chicago', 'Atlanta', 'Houston', 'Seattle', 'Miami'];
                                valueToFill = cities[Math.floor(Math.random() * cities.length)];
                            } else if (name.includes("state") || id.includes("state") || placeholder.includes("state")) {
                                const states = ['NY', 'CA', 'IL', 'GA', 'TX', 'WA', 'FL'];
                                valueToFill = states[Math.floor(Math.random() * states.length)];
                            } else if (tagName === "textarea" || name.includes("message") || name.includes("comment") || name.includes("subject") || id.includes("message")) {
                                valueToFill = message;
                            } else if (type === "text" || name.includes("company") || name.includes("job") || name.includes("address")) {
                                valueToFill = faker.company.name ? faker.company.name() : "Acme Corp";
                            }
                            
                            if (valueToFill) {
                                await input.click({ force: true });
                                await sleep(200);
                                await input.fill(valueToFill);
                                logger(`[Frame Form] Filled field [name="${name}", id="${id}"] with: ${valueToFill}`);
                                frameFilledAny = true;
                                filledAny = true;
                                await sleep(Math.random() * 500 + 300);
                            }
                        } catch (innerErr) {
                            logger(`[WARNING] Skipping form field fill: ${innerErr.message}`);
                        }
                    }
                }

                // Handle checkboxes (e.g. Terms / Consent opt-ins)
                if (checkboxes.length > 0) {
                    for (const cb of checkboxes) {
                        try {
                            if (!(await cb.isVisible())) continue;
                            const isChecked = await cb.isChecked();
                            if (!isChecked) {
                                const id = ((await cb.getAttribute("id")) || "").toLowerCase();
                                const name = ((await cb.getAttribute("name")) || "").toLowerCase();
                                logger(`[Frame Form] Checking checkbox [id="${id}", name="${name}"]...`);
                                await cb.click({ force: true });
                                frameFilledAny = true;
                                filledAny = true;
                                await sleep(300);
                            }
                        } catch (innerErr) {
                            logger(`[WARNING] Skipping checkbox check: ${innerErr.message}`);
                        }
                    }
                }

                // Handle radio buttons (e.g. Gender selection)
                if (radios.length > 0) {
                    const radioGroups = {};
                    for (const rb of radios) {
                        try {
                            if (!(await rb.isVisible())) continue;
                            const name = (await rb.getAttribute("name")) || "unnamed";
                            if (!radioGroups[name]) {
                                radioGroups[name] = [];
                            }
                            radioGroups[name].push(rb);
                        } catch (e) {}
                    }
                    
                    for (const name of Object.keys(radioGroups)) {
                        try {
                            const group = radioGroups[name];
                            let anyChecked = false;
                            for (const rb of group) {
                                if (await rb.isChecked()) {
                                    anyChecked = true;
                                    break;
                                }
                            }
                            if (!anyChecked && group.length > 0) {
                                const choice = group[Math.floor(Math.random() * group.length)];
                                const id = ((await choice.getAttribute("id")) || "").toLowerCase();
                                logger(`[Frame Form] Selecting radio option [name="${name}", id="${id}"]...`);
                                await choice.click({ force: true });
                                frameFilledAny = true;
                                filledAny = true;
                                await sleep(300);
                            }
                        } catch (innerErr) {
                            logger(`[WARNING] Skipping radio select: ${innerErr.message}`);
                        }
                    }
                }
                
                if (frameFilledAny) {
                    logger("[SUCCESS] Frame form fields, checkboxes and options updated.");
                    
                    // Comprehensive submit button search in this frame
                    const submitSelectors = [
                        "button[type='submit']",
                        "input[type='submit']",
                        "button:has-text('Submit')",
                        "button:has-text('Send')",
                        "button:has-text('Register')",
                        "button:has-text('Sign Up')",
                        "button:has-text('Apply')",
                        "button:has-text('Join')",
                        "button:has-text('Subscribe')",
                        "input[value='Submit']",
                        "input[value='Send']",
                        "input[value='Register']",
                        "input[value='Sign Up']",
                        "input[value='Apply']"
                    ];
                    
                    let submitBtn = null;
                    for (const sel of submitSelectors) {
                        try {
                            const btn = await frame.$(sel);
                            if (btn && await btn.isVisible()) {
                                submitBtn = btn;
                                break;
                            }
                        } catch (e) {}
                    }
                    
                    if (submitBtn) {
                        logger(`[Frame Form] Clicking form submit button...`);
                        await submitBtn.scrollIntoViewIfNeeded();
                        await sleep(300);
                        await submitBtn.click({ force: true });
                        await sleep(5000);
                    } else {
                        logger("[WARNING] No visible form submit button matched standard selectors in this frame.");
                    }
                }
            } catch (frameErr) {
                logger(`[WARNING] Error filling form in subframe: ${frameErr.message}`);
            }
        }
    } catch (e) {
        logger(`[WARNING] Error during form filling: ${e.message}`);
    }
}

async function injectFloatingButton(page) {
    try {
        await page.evaluate(() => {
            if (document.getElementById('faker-floating-btn')) return;
            const btn = document.createElement('div');
            btn.id = 'faker-floating-btn';
            btn.innerText = '⚡ Fill Form';
            btn.style.position = 'fixed';
            btn.style.bottom = '30px';
            btn.style.right = '30px';
            btn.style.zIndex = '9999999';
            btn.style.backgroundColor = '#10b981';
            btn.style.color = '#ffffff';
            btn.style.padding = '12px 20px';
            btn.style.borderRadius = '50px';
            btn.style.boxShadow = '0 6px 16px rgba(0,0,0,0.4)';
            btn.style.cursor = 'grab';
            btn.style.fontWeight = '700';
            btn.style.fontSize = '14px';
            btn.style.fontFamily = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
            btn.style.userSelect = 'none';
            btn.style.display = 'flex';
            btn.style.alignItems = 'center';
            btn.style.gap = '6px';
            btn.style.border = '2px solid rgba(255,255,255,0.2)';
            
            // Drag support
            let isDragging = false;
            let startX, startY;
            
            btn.addEventListener('mousedown', (e) => {
                isDragging = true;
                startX = e.clientX - btn.offsetLeft;
                startY = e.clientY - btn.offsetTop;
                btn.style.cursor = 'grabbing';
            });
            
            document.addEventListener('mousemove', (e) => {
                if (isDragging) {
                    btn.style.left = (e.clientX - startX) + 'px';
                    btn.style.top = (e.clientY - startY) + 'px';
                    btn.style.bottom = 'auto';
                    btn.style.right = 'auto';
                }
            });
            
            document.addEventListener('mouseup', (e) => {
                if (isDragging) {
                    isDragging = false;
                    btn.style.cursor = 'grab';
                }
            });
            
            btn.addEventListener('click', (e) => {
                window.triggerFakerFill();
            });
            
            document.body.appendChild(btn);
        });
    } catch (e) {}
}

function isValidContentLink(href, text, currentUrl) {
    if (!href) return false;
    const hrefLower = href.toLowerCase().trim();
    const textLower = text ? text.toLowerCase().trim() : "";

    const excludedProtocols = ["javascript:", "mailto:", "tel:", "sms:", "data:", "ftp:"];
    if (excludedProtocols.some(p => hrefLower.startsWith(p))) {
        return false;
    }

    if (hrefLower.startsWith("#")) {
        return false;
    }

    const blacklist = ["privacy", "terms", "condition", "disclaimer", "contact", "cookie", "legal", "logout"];
    if (blacklist.some(word => hrefLower.includes(word) || textLower.includes(word))) {
        return false;
    }

    try {
        const absoluteHref = new URL(href, currentUrl).href;
        const parsedCurr = new URL(currentUrl);
        const parsedAbs = new URL(absoluteHref);

        const currHost = parsedCurr.hostname.toLowerCase();
        const absHost = parsedAbs.hostname.toLowerCase();

        if (!absHost) return false;

        if (absHost !== currHost && !absHost.endsWith("." + currHost) && !currHost.endsWith("." + absHost)) {
            return false;
        }

        return true;
    } catch (e) {
        return false;
    }
}

function isValidExternalContentLink(href, text) {
    if (!href) return false;
    const hrefLower = href.toLowerCase().trim();
    const textLower = text ? text.toLowerCase().trim() : "";

    const excludedProtocols = ["javascript:", "mailto:", "tel:", "sms:", "data:", "ftp:"];
    if (excludedProtocols.some(p => hrefLower.startsWith(p))) {
        return false;
    }

    if (hrefLower.startsWith("#")) {
        return false;
    }

    const blacklist = ["privacy", "terms", "condition", "disclaimer", "contact", "cookie", "legal", "logout"];
    if (blacklist.some(word => hrefLower.includes(word) || textLower.includes(word))) {
        return false;
    }

    return true;
}

async function clickAdvertiserInitiationButton(page, logger) {
    logger("[Advertiser Flow] Searching for the 'Visit Website' button or link to start the flow...");
    try {
        const visitKeywords = [
            "visit website", "visit site", "go to website", "visit advertiser", 
            "click here to visit", "visit", "go to advertiser", "get link", 
            "go to site", "open website", "open site", "website visit", "click here"
        ];
        
        const frames = page.frames();
        for (const frame of frames) {
            try {
                const elements = await frame.$$("a, button, input[type='button'], input[type='submit'], [role='button']");
                for (const el of elements) {
                    try {
                        if (!(await el.isVisible())) continue;
                        const text = ((await el.textContent()) || "").toLowerCase().trim();
                        const val = ((await el.getAttribute("value")) || "").toLowerCase().trim();
                        const id = ((await el.getAttribute("id")) || "").toLowerCase().trim();
                        const cls = ((await el.getAttribute("class")) || "").toLowerCase().trim();
                        
                        const matchesKeyword = visitKeywords.some(kw => 
                            text === kw || text.includes(kw) || val === kw || val.includes(kw)
                        );
                        
                        const matchesAttr = (id.includes("visit") || cls.includes("visit") || id.includes("btn") || cls.includes("btn")) && 
                                            (text.includes("visit") || text.includes("go") || text.includes("site") || text.includes("website"));
                        
                        if (matchesKeyword || matchesAttr) {
                            logger(`[SUCCESS] [Advertiser Flow] Found advertiser initiation button: "${text || val}" (id: ${id}, class: ${cls}). Clicking it...`);
                            
                            const box = await el.boundingBox();
                            if (box) {
                                let tx = Math.round(box.x + box.width / 2);
                                let ty = Math.round(box.y + box.height / 2);
                                tx = Math.max(10, Math.min(tx, 1200));
                                ty = Math.max(10, Math.min(ty, 750));
                                await humanMouseMove(page, [
                                    Math.floor(Math.random() * 500) + 100,
                                    Math.floor(Math.random() * 400) + 100
                                ], [tx, ty]);
                            }
                            
                            await el.click({ force: true });
                            return true;
                        }
                    } catch (inner) {}
                }
            } catch (frameErr) {}
        }
    } catch (e) {
        logger(`[WARNING] Error searching for advertiser button: ${e.message}`);
    }
    
    logger("[WARNING] Could not find specific 'Visit Website' button. Falling back to random content link...");
    return await clickRandomContentLink(page, logger);
}

async function clickRandomContentLink(page, logger) {
    logger("Selecting a random valid content link to click...");
    try {
        const validLinks = [];
        const currentUrl = page.url();
        const frames = page.frames();

        // Pass 1: Try to find valid internal content links in all frames
        for (const frame of frames) {
            try {
                const links = await frame.$$("a");
                for (const l of links) {
                    try {
                        if (await l.isVisible()) {
                            const box = await l.boundingBox();
                            if (!box || box.width <= 0 || box.height <= 0) continue;
                            
                            const href = await l.getAttribute("href");
                            const text = await l.textContent();
                            if (isValidContentLink(href, text, currentUrl)) {
                                validLinks.push({ el: l, href });
                            }
                        }
                    } catch (e) {}
                }
            } catch (e) {}
        }

        // Pass 2: Fallback to any external links (ads, parking queries) if no internal links exist
        if (validLinks.length === 0) {
            logger("[WARNING] No valid internal links found. Checking for external links (ads, parking queries) in all frames...");
            for (const frame of frames) {
                try {
                    const links = await frame.$$("a");
                    for (const l of links) {
                        try {
                            if (await l.isVisible()) {
                                const box = await l.boundingBox();
                                if (!box || box.width <= 0 || box.height <= 0) continue;
                                
                                const href = await l.getAttribute("href");
                                const text = await l.textContent();
                                if (isValidExternalContentLink(href, text)) {
                                    validLinks.push({ el: l, href });
                                }
                            }
                        } catch (e) {}
                    }
                } catch (e) {}
            }
        }

        if (validLinks.length === 0) {
            logger("[WARNING] No valid content/navigation links found on target page.");
            return false;
        }

        const choice = validLinks[Math.floor(Math.random() * validLinks.length)];
        logger(`Valid link selected: ${choice.href}`);

        try {
            await choice.el.scrollIntoViewIfNeeded();
            await sleep(Math.random() * 700 + 500); // 0.5s to 1.2s
        } catch (e) {}

        const box = await choice.el.boundingBox();
        if (box) {
            let tx = Math.round(box.x + box.width / 2);
            let ty = Math.round(box.y + box.height / 2);
            tx = Math.max(10, Math.min(tx, 1200));
            ty = Math.max(10, Math.min(ty, 750));
            await humanMouseMove(page, [
                Math.floor(Math.random() * 700) + 100,
                Math.floor(Math.random() * 500) + 100
            ], [tx, ty], 20);
        }

        await choice.el.click({ force: true });
        logger("[SUCCESS] Valid content link clicked.");
        return true;
    } catch (e) {
        logger(`[ERROR] Failed to click valid content link: ${e.message}`);
        return false;
    }
}

function getRandomPresetUa(osName) {
    const chromeVer = `${Math.floor(Math.random() * 7) + 120}.0.${Math.floor(Math.random() * 500) + 6000}.${Math.floor(Math.random() * 100) + 100}`;
    
    if (osName === "Windows") {
        const winVer = Math.random() < 0.5 ? "10.0; Win64; x64" : "10.0";
        return `Mozilla/5.0 (Windows NT ${winVer}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVer} Safari/537.36`;
    } else if (osName === "macOS") {
        const macVer = ["10_15_7", "11_7_10", "12_6_9", "13_5_2", "14_0"][Math.floor(Math.random() * 5)];
        return `Mozilla/5.0 (Macintosh; Intel Mac OS X ${macVer}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVer} Safari/537.36`;
    } else if (osName === "Android") {
        const androidVer = Math.floor(Math.random() * 3) + 12; // 12 to 14
        const device = ["Pixel 6", "Pixel 7", "SM-G998B", "SM-S908B"][Math.floor(Math.random() * 4)];
        return `Mozilla/5.0 (Linux; Android ${androidVer}; ${device}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVer} Mobile Safari/537.36`;
    } else if (osName === "iOS") {
        const iosVer = ["16_5", "16_6", "17_0", "17_1"][Math.floor(Math.random() * 4)];
        return `Mozilla/5.0 (iPhone; CPU iPhone OS ${iosVer} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${Math.floor(Math.random() * 2) + 16}.0 Mobile/15E148 Safari/604.1`;
    } else {
        return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVer} Safari/537.36`;
    }
}

function generateRealisticAdsPowerFingerprint(activeOs, uaString) {
    const isMobile = (activeOs === "Android" || activeOs === "iOS");
    
    // Choose standard screen resolution
    let screenResolution = "1920_1080";
    if (isMobile) {
        const mobileRes = ["390_844", "412_915", "360_800", "414_896", "375_812"];
        screenResolution = mobileRes[Math.floor(Math.random() * mobileRes.length)];
    } else {
        const desktopRes = ["1920_1080", "1536_864", "1440_900", "1366_768", "2560_1440"];
        screenResolution = desktopRes[Math.floor(Math.random() * desktopRes.length)];
    }
    
    // Choose realistic hardware concurrency (CPU Cores)
    let hardwareConcurrency = 8;
    if (!isMobile) {
        const desktopCores = [4, 8, 12, 16];
        hardwareConcurrency = desktopCores[Math.floor(Math.random() * desktopCores.length)];
    }
    
    // Choose realistic device memory (RAM in GB)
    let deviceMemory = 8;
    if (isMobile) {
        const mobileRam = [6, 8, 12];
        deviceMemory = mobileRam[Math.floor(Math.random() * mobileRam.length)];
    } else {
        const desktopRam = [8, 16, 32];
        deviceMemory = desktopRam[Math.floor(Math.random() * desktopRam.length)];
    }
    
    const osMap = { "Windows": "win", "Android": "android", "iOS": "ios", "macOS": "mac" };
    
    return {
        os: osMap[activeOs] || "win",
        ua: uaString,
        screen_resolution: screenResolution,
        hardware_concurrency: hardwareConcurrency,
        device_memory: deviceMemory,
        canvas: "1",
        webgl: "1",
        webgl_font_fingerprint: "1",
        audio: "1",
        rects: "1",
        webrtc: "proxy",
        timezone: "1",
        location: "ask",
        language: ["en-US", "en"]
    };
}

function getWeightedOs(weights) {
    const total = Object.values(weights).reduce((sum, val) => sum + val, 0);
    if (total === 0) return "Windows";

    const roll = Math.random() * total;
    let current = 0;
    for (const [osName, weight] of Object.entries(weights)) {
        current += weight;
        if (roll <= current) {
            return osName;
        }
    }
    return "Windows";
}

async function dismissOverlays(page, logger) {
    try {
        try {
            await page.keyboard.press("Escape");
            await sleep(500);
        } catch (e) {}

        const closeSelectors = [
            "div[aria-label='Close'][role='button']",
            "div[aria-label='close'][role='button']",
            "div[aria-label='Close']",
            "div[aria-label='close']",
            "[aria-label='Close']",
            "[aria-label='close']",
            "div[aria-label='Dismiss']",
            "div[aria-label='dismiss']"
        ];
        for (const sel of closeSelectors) {
            const btn = await page.$(sel);
            if (btn && await btn.isVisible()) {
                logger(`Bypassing overlay popup... Clicking Close button '${sel}'`);
                await btn.click();
                await sleep(2000);
                return;
            }
        }

        const cookieSelectors = [
            "button:has-text('Accept All')", "button:has-text('Allow all')",
            "button:has-text('Only allow essential')", "button:has-text('Reject All')",
            "button:has-text('Cookies')", "button:has-text('Close')",
            "div[role='dialog'] button", "div#cookie-banner button"
        ];
        for (const sel of cookieSelectors) {
            const btn = await page.$(sel);
            if (btn && await btn.isVisible()) {
                logger(`Bypassing cookie prompt... Clicking button '${sel}'`);
                await btn.click();
                await sleep(2000);
                break;
            }
        }
    } catch (e) {
        logger(`Overlay dismissal skipped/settled: ${e.message}`);
    }
}

async function findParkedQueryLinks(page, logger) {
    const queryLinks = [];
    const frames = page.frames();
    
    for (const frame of frames) {
        try {
            const anchors = await frame.$$("a");
            for (const a of anchors) {
                try {
                    if (!(await a.isVisible())) continue;
                    const box = await a.boundingBox();
                    if (!box || box.width <= 0 || box.height <= 0) continue;

                    const href = (await a.getAttribute("href")) || "";
                    const hrefLower = href.toLowerCase();
                    const text = (await a.textContent()) || "";
                    const textLower = text.toLowerCase();

                    // Check if inside .yahooRS container (up the DOM tree)
                    const isInsideYahooRS = await a.evaluate(el => !!el.closest('.yahooRS'));
                    
                    // Check standard parking URL parameters
                    const hasParkingParams = hrefLower.includes("searchquery=") || hrefLower.includes("qs=") || hrefLower.includes("rootdomain=") || hrefLower.includes("parking");

                    // Check parent/element class or ID containing search/query/keyword
                    const hasQueryClassOrId = await a.evaluate(el => {
                        const checkStr = (str) => {
                            if (!str) return false;
                            const s = str.toLowerCase();
                            return s.includes("query") || s.includes("keyword") || s.includes("term") || s.includes("search");
                        };
                        
                        if (checkStr(el.className) || checkStr(el.id)) return true;
                        
                        let parent = el.parentElement;
                        for (let depth = 0; depth < 3 && parent; depth++) {
                            if (checkStr(parent.className) || checkStr(parent.id)) return true;
                            parent = parent.parentElement;
                        }
                        return false;
                    });

                    if (isInsideYahooRS || hasParkingParams || hasQueryClassOrId) {
                        queryLinks.push(a);
                    }
                } catch (e) {}
            }
        } catch (e) {}
    }
    return queryLinks;
}

async function findTargetLink(page, landingUrl, targetUrl, logger) {
    const targetHost = new URL(targetUrl).hostname.toLowerCase();
    const parsedLanding = new URL(landingUrl);
    const landingHost = parsedLanding.hostname.toLowerCase();
    
    const landingParts = landingHost.split('.');
    let landingDomain = landingHost;
    if (landingParts.length >= 2) {
        const tlds = ["com", "co", "org", "net", "edu", "gov", "mil"];
        if (tlds.includes(landingParts[landingParts.length - 2])) {
            landingDomain = landingParts.slice(-3).join('.');
        } else {
            landingDomain = landingParts.slice(-2).join('.');
        }
    }

    logger(`Searching for target link. Target host: ${targetHost}, Landing main domain: ${landingDomain}`);

    for (let attempt = 0; attempt < 15; attempt++) {
        try {
            if (attempt > 0 && attempt % 3 === 0) {
                logger("Scrolling down slightly to trigger lazy-loading of links...");
                await page.evaluate(() => window.scrollBy(0, 300));
                await sleep(1500);
            }

            const anchors = await page.$$("a");
            for (const a of anchors) {
                try {
                    if (!(await a.isVisible())) continue;
                    const box = await a.boundingBox();
                    if (!box || box.width <= 0 || box.height <= 0) continue;

                    const href = await a.getAttribute("href");
                    const text = (await a.textContent()) || "";

                    if (!href) continue;

                    const hrefLower = href.toLowerCase();
                    const textLower = text.toLowerCase();

                    const isTargetInHref = hrefLower.includes(targetHost) || hrefLower.includes(targetUrl.toLowerCase());
                    const isTargetInText = textLower.includes(targetHost) || textLower.includes(targetUrl.toLowerCase());

                    if (isTargetInHref) {
                        logger(`Target link discovered in anchor href: ${href}`);
                        return a;
                    }

                    if (isTargetInText) {
                        const isRelative = !(hrefLower.startsWith("http://") || hrefLower.startsWith("https://") || hrefLower.startsWith("//"));
                        const isFacebookRedirect = hrefLower.includes("l.facebook.com/l.php") || hrefLower.includes("lm.facebook.com/l.php");
                        const isLandingInternal = (hrefLower.includes(landingDomain) || isRelative) && !isFacebookRedirect;

                        if (isLandingInternal) {
                            continue;
                        }

                        logger(`Target link discovered in anchor text: '${text.trim()}' with external href: ${href}`);
                        return a;
                    }
                } catch (e) {}
            }

            // Fallback: If no direct target link is found, check for parked query links
            const queryLinks = await findParkedQueryLinks(page, logger);
            if (queryLinks.length > 0) {
                const selectedQueryLink = queryLinks[Math.floor(Math.random() * queryLinks.length)];
                const queryText = (await selectedQueryLink.textContent()) || "";
                const queryHref = (await selectedQueryLink.getAttribute("href")) || "";
                logger(`[SUCCESS] No direct target link matching host '${targetHost}' found, but detected ${queryLinks.length} parked query links on landing page. Selecting random query link: '${queryText.trim()}' (${queryHref})`);
                return selectedQueryLink;
            }
        } catch (e) {
            logger(`DOM context was reset or querying failed (attempt ${attempt+1}): ${e.message}. Waiting to settle...`);
        }
        await sleep(1500);
    }
    return null;
}

async function runPlaywrightFlow(wsEndpoint, landingUrl, targetUrl, userAgent, logger, stopCheck, stayTimes = null) {
    logger(`Connecting Playwright over CDP to WebSocket: ${wsEndpoint}`);
    let browser;
    try {
        browser = await playwright.chromium.connectOverCDP(wsEndpoint);
        const contexts = browser.contexts();
        if (!contexts || contexts.length === 0) {
            logger("[ERROR] No context found on CDP browser instance.");
            return false;
        }

        const context = contexts[0];
        const pages = context.pages();
        const page = pages.length > 0 ? pages[0] : await context.newPage();

        let activePage = page;
        global.activePlaywrightPage = page;

        if (stayTimes && stayTimes.floatingButton === true) {
            try {
                await context.exposeFunction('triggerFakerFill', async () => {
                    logger("[Manual Fill] Floating button clicked! Filling form fields with Faker...");
                    await fillFormIfPresent(activePage, logger);
                });

                await context.addInitScript(() => {
                    function createButton() {
                        if (document.getElementById('faker-floating-btn')) return;
                        const btn = document.createElement('div');
                        btn.id = 'faker-floating-btn';
                        btn.innerText = '⚡ Fill Form';
                        btn.style.position = 'fixed';
                        btn.style.bottom = '30px';
                        btn.style.right = '30px';
                        btn.style.zIndex = '99999999';
                        btn.style.backgroundColor = '#10b981';
                        btn.style.color = '#ffffff';
                        btn.style.padding = '12px 20px';
                        btn.style.borderRadius = '50px';
                        btn.style.boxShadow = '0 6px 16px rgba(0,0,0,0.4)';
                        btn.style.cursor = 'grab';
                        btn.style.fontWeight = '700';
                        btn.style.fontSize = '14px';
                        btn.style.fontFamily = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
                        btn.style.userSelect = 'none';
                        btn.style.display = 'flex';
                        btn.style.alignItems = 'center';
                        btn.style.gap = '6px';
                        btn.style.border = '2px solid rgba(255,255,255,0.2)';
                        
                        let isDragging = false;
                        let startX, startY;
                        
                        btn.addEventListener('mousedown', (e) => {
                            isDragging = true;
                            startX = e.clientX - btn.offsetLeft;
                            startY = e.clientY - btn.offsetTop;
                            btn.style.cursor = 'grabbing';
                        });
                        
                        document.addEventListener('mousemove', (e) => {
                            if (isDragging) {
                                btn.style.left = (e.clientX - startX) + 'px';
                                btn.style.top = (e.clientY - startY) + 'px';
                                btn.style.bottom = 'auto';
                                btn.style.right = 'auto';
                            }
                        });
                        
                        document.addEventListener('mouseup', () => {
                            if (isDragging) {
                                isDragging = false;
                                btn.style.cursor = 'grab';
                            }
                        });
                        
                        btn.addEventListener('click', () => {
                            if (window.triggerFakerFill) {
                                window.triggerFakerFill();
                            }
                        });
                        
                        document.body.appendChild(btn);
                    }
                    
                    if (document.body) {
                        createButton();
                    } else {
                        window.addEventListener('DOMContentLoaded', createButton);
                    }
                });
            } catch (e) {
                logger(`[WARNING] Failed to initialize floating button: ${e.message}`);
            }
        }

        try {
            await page.setViewportSize({ width: 1280, height: 800 });
        } catch (e) {}

        // Force browser window to the front and focus
        try {
            await page.bringToFront();
            const cdp = await page.context().newCDPSession(page);
            await cdp.send('Page.bringToFront').catch(() => {});
            await page.evaluate(() => { window.focus(); }).catch(() => {});
        } catch (e) {}

        if (userAgent) {
            logger('Injecting user-configured User-Agent via CDP...');
            const cdp = await page.context().newCDPSession(page);
            await cdp.send('Network.setUserAgentOverride', { userAgent });
        }

        const navUrl = landingUrl;
        logger('Navigating directly to Landing URL (Referral link): ' + navUrl);
        try {
            await page.goto(navUrl, { waitUntil: 'load', timeout: 30000 });
            await page.bringToFront();
            const cdp = await page.context().newCDPSession(page);
            await cdp.send('Page.bringToFront').catch(() => {});
            await page.evaluate(() => { window.focus(); }).catch(() => {});
        } catch (e) {
            logger('[WARNING] Page load timeout/error: ' + e.message + '. Attempting to proceed anyway.');
        }

        logger('Waiting for landing page redirections to settle...');
        let lastUrl = page.url();
        const settleAttempts = 12;
        for (let i = 0; i < settleAttempts; i++) {
            await sleep(500);
            const currentUrl = page.url();
            if (currentUrl !== lastUrl) {
                logger(`Detected redirection: ${lastUrl} -> ${currentUrl}. Resetting wait...`);
                lastUrl = currentUrl;
                try {
                    await page.waitForLoadState("domcontentloaded", { timeout: 5000 });
                } catch (e) {}
            }
        }

        await sleep(5000);

        logger("Checking for common overlays or login popups to close...");
        await dismissOverlays(page, logger);

        let targetLink = null;
        let successNavigation = false;
        activePage = page;
        global.activePlaywrightPage = page;

        const targetHost = new URL(targetUrl).hostname.toLowerCase();
        const newPages = [];
        context.on("page", p => newPages.push(p));

        for (let clickAttempt = 1; clickAttempt <= 3; clickAttempt++) {
            logger(`Target link search & click attempt ${clickAttempt}/3...`);

            await dismissOverlays(page, logger);

            targetLink = await findTargetLink(page, landingUrl, targetUrl, logger);
            if (!targetLink) {
                logger(`[WARNING] Target link not found on attempt ${clickAttempt}/3.`);
                if (clickAttempt === 3) {
                    logger("[ERROR] Target Website URL link not found on landing page after 3 attempts. Terminating run.");
                    return false;
                }
                await sleep(2000);
                continue;
            }

            try {
                await targetLink.scrollIntoViewIfNeeded();
                await sleep(Math.random() * 700 + 500);
                await targetLink.waitForElementState("stable", { timeout: 5000 });
            } catch (e) {
                logger(`[WARNING] Target link stability check failed: ${e.message}. Retrying DOM query...`);
                await sleep(1000);
                continue;
            }

            logger("Simulating mouse delay before clicking target link...");
            await sleep(Math.random() * 2000 + 2000);

            try {
                const box = await targetLink.boundingBox();
                if (box) {
                    let tx = Math.round(box.x + box.width / 2);
                    let ty = Math.round(box.y + box.height / 2);
                    tx = Math.max(10, Math.min(tx, 1200));
                    ty = Math.max(10, Math.min(ty, 750));
                    await humanMouseMove(page, [
                        Math.floor(Math.random() * 400) + 100,
                        Math.floor(Math.random() * 400) + 100
                    ], [tx, ty]);
                }

                await targetLink.click({ force: true, timeout: 10000 });
                await sleep(5000);

                if (newPages.length > 0) {
                    logger("[SUCCESS] Switched focus: Target opened in a new tab.");
                    activePage = newPages[newPages.length - 1];
                    global.activePlaywrightPage = activePage;
                    try {
                        await activePage.bringToFront();
                        const cdp = await activePage.context().newCDPSession(activePage);
                        await cdp.send('Page.bringToFront').catch(() => {});
                        await activePage.evaluate(() => { window.focus(); }).catch(() => {});
                    } catch (e) {}
                } else {
                    logger("[SUCCESS] Switched focus: Continuing in the same tab.");
                    activePage = page;
                    global.activePlaywrightPage = page;
                    try {
                        await activePage.bringToFront();
                        const cdp = await activePage.context().newCDPSession(activePage);
                        await cdp.send('Page.bringToFront').catch(() => {});
                        await activePage.evaluate(() => { window.focus(); }).catch(() => {});
                    } catch (e) {}
                }

                successNavigation = true;
                break;
            } catch (clickErr) {
                logger(`[WARNING] Click attempt ${clickAttempt} failed to navigate: ${clickErr.message}. Retrying...`);
                await sleep(1500);
            }
        }

        if (!successNavigation) {
            logger("[ERROR] Navigation to target URL failed. Terminating run.");
            return false;
        }

        await sleep(2000);
        let currentUrl = activePage.url().toLowerCase();
        if (currentUrl.includes("facebook.com/l.php") || currentUrl.includes("l.facebook.com")) {
            logger("[WARNING] Stuck on Facebook redirect page. Attempting to click proceed link...");
            let proceedLink = null;
            try {
                const anchors = await activePage.$$("a");
                for (const a of anchors) {
                    const href = (await a.getAttribute("href")) || "";
                    if (href.toLowerCase().includes(targetHost) || href.toLowerCase().includes(targetUrl.toLowerCase())) {
                        if (!href.toLowerCase().includes("facebook.com")) {
                            proceedLink = a;
                            break;
                        }
                    }
                }
            } catch (e) {}

            if (proceedLink) {
                try {
                    await proceedLink.click({ force: true, timeout: 5000 });
                    logger("Clicked proceed link on Facebook warning page.");
                    await sleep(2000);
                } catch (e) {
                    logger(`[WARNING] Failed to click proceed link: ${e.message}`);
                }
            }
        }

        logger(`Waiting for redirection to settle on target host: ${targetHost}...`);
        let redirectSettled = false;
        for (let i = 0; i < 40; i++) {
            try {
                const url = activePage.url().toLowerCase();
                if (url.includes(targetHost)) {
                    logger(`Redirection settled on target URL: ${activePage.url()}`);
                    redirectSettled = true;
                    break;
                }
            } catch (e) {}
            await sleep(500);
        }

        if (!redirectSettled) {
            logger(`[WARNING] Redirection did not settle on target host ${targetHost} in time. Current URL: ${activePage.url()}`);
        }

        try {
            await activePage.waitForLoadState("load", { timeout: 20000 });
        } catch (e) {
            logger(`[WARNING] Timed out waiting for load state: ${e.message}. Proceeding anyway.`);
        }

        logger(`Verifying target page rendering on URL: ${activePage.url()}`);
        const verified = await checkContentWithRefresh(activePage, logger);
        if (!verified) {
            logger("[ERROR] Target page failed content verification (3x reloads exceeded). Marking as failed.");
            return false;
        }

        for (const pTab of context.pages()) {
            if (pTab !== activePage) {
                try {
                    await pTab.close();
                    logger("Closed unnecessary tab.");
                } catch (ce) {
                    logger(`[WARNING] Failed to close unnecessary tab: ${ce.message}`);
                }
            }
        }

        let p1Min = 30;
        let p1Max = 40;
        if (stayTimes && typeof stayTimes.page1StayMin === 'number' && typeof stayTimes.page1StayMax === 'number') {
            p1Min = stayTimes.page1StayMin;
            p1Max = stayTimes.page1StayMax;
        }
        if (p1Max < p1Min) p1Max = p1Min;
        const range1 = p1Max - p1Min;
        const hoverDur = Math.floor(Math.random() * (range1 + 1)) + p1Min;

        logger(`Starting natural human mouse/impress loop on Page 1 for ${hoverDur} seconds...`);
        await simulateHumanEngagement(activePage, hoverDur, logger);

        if (stopCheck()) {
            logger("[STOP] Stop requested. Halting loop execution.");
            return false;
        }

        logger("Selecting a random internal link on target site to click...");
        const linkClicked = await clickRandomContentLink(activePage, logger);
        
        let p2Min = 40;
        let p2Max = 55;
        if (stayTimes && typeof stayTimes.page2StayMin === 'number' && typeof stayTimes.page2StayMax === 'number') {
            p2Min = stayTimes.page2StayMin;
            p2Max = stayTimes.page2StayMax;
        }
        if (p2Max < p2Min) p2Max = p2Min;
        const range2 = p2Max - p2Min;
        const p2Dur = Math.floor(Math.random() * (range2 + 1)) + p2Min;

        if (!linkClicked) {
            logger("[WARNING] No valid content/navigation links found on target page. Staying on the current page for secondary engagement.");
            logger(`Starting secondary impression hovering on Page 1 for ${p2Dur} seconds...`);
            await simulateHumanEngagement(activePage, p2Dur, logger);
        } else {
            try {
                await activePage.waitForLoadState("load", { timeout: 20000 });
            } catch (e) {
                logger(`[WARNING] Timed out waiting for load state on Page 2: ${e.message}`);
            }
            await sleep(2000);

            logger(`Verifying secondary page content rendering on URL: ${activePage.url()}`);
            const verifiedP2 = await checkContentWithRefresh(activePage, logger);
            if (!verifiedP2) {
                logger("[ERROR] Secondary page failed content check. Marking run as failed.");
                return false;
            }

            logger(`Starting secondary impression hovering on Page 2 for ${p2Dur} seconds...`);
            await simulateHumanEngagement(activePage, p2Dur, logger);
        }

        const isAdvertiserFlow = stayTimes && stayTimes.advertiserFlow === true;
        if (isAdvertiserFlow) {
            logger("[Advertiser Flow] Initiating Advertiser flow. Searching for a link on current page...");
            const newPages = [];
            context.on("page", p => newPages.push(p));

            const successClick = await clickAdvertiserInitiationButton(activePage, logger);
            if (successClick) {
                logger("[Advertiser Flow] Advertiser link clicked. Waiting 5 seconds for navigation...");
                await sleep(5000);
                
                let advertiserPage = activePage;
                if (newPages.length > 0) {
                    advertiserPage = newPages[newPages.length - 1];
                    global.activePlaywrightPage = advertiserPage;
                    try {
                        await advertiserPage.bringToFront();
                        const cdp = await advertiserPage.context().newCDPSession(advertiserPage);
                        await cdp.send('Page.bringToFront').catch(() => {});
                        await advertiserPage.evaluate(() => { window.focus(); }).catch(() => {});
                    } catch (e) {}
                } else {
                    global.activePlaywrightPage = advertiserPage;
                }
                
                logger(`[Advertiser Flow] Connected to Advertiser Website: ${advertiserPage.url()}`);
                
                const pageCount = Math.floor(Math.random() * 3) + 5; // 5 to 7 pages
                logger(`[Advertiser Flow] Scheduled to visit ${pageCount} advertiser pages...`);
                
                for (let pIdx = 1; pIdx <= pageCount; pIdx++) {
                    if (stopCheck()) {
                        logger("[STOP] Stop requested. Halting Advertiser flow.");
                        return false;
                    }
                    
                    logger(`[Advertiser Flow] Visiting Advertiser Page ${pIdx}/${pageCount} (URL: ${advertiserPage.url()})...`);
                    
                    try {
                        await advertiserPage.waitForLoadState("load", { timeout: 15000 }).catch(() => {});
                    } catch (e) {}
                    await sleep(2000);
                    
                    // Dismiss cookies/consent overlays first
                    await dismissCookiesAndConsent(advertiserPage, logger);
                    
                    // Calculate stay time for this page
                    let pageStayTime = 0;
                    if (pIdx === 1) {
                        pageStayTime = Math.floor(Math.random() * 61) + 60; // 60-120 seconds (1-2 mins)
                        logger(`[Advertiser Flow] First page stay. Staying for ${pageStayTime} seconds...`);
                    } else {
                        pageStayTime = Math.floor(Math.random() * 21) + 35; // 35-55 seconds
                        logger(`[Advertiser Flow] Internal page stay. Staying for ${pageStayTime} seconds...`);
                    }
                    
                    // Stay and simulate human engagement (scrolling, wiggling, hovering)
                    await simulateHumanEngagement(advertiserPage, pageStayTime, logger);
                    await sleep(1000);
                    
                    // Form filling
                    await fillFormIfPresent(advertiserPage, logger);
                    await sleep(2000);
                    
                    if (pIdx < pageCount) {
                        logger("[Advertiser Flow] Selecting random internal link on advertiser site to click...");
                        const advertiserLinkClicked = await clickRandomContentLink(advertiserPage, logger);
                        if (!advertiserLinkClicked) {
                            logger("[Advertiser Flow] No more internal links found on advertiser website. Ending flow early.");
                            break;
                        }
                        await sleep(3000);
                        if (newPages.length > 0) {
                            advertiserPage = newPages[newPages.length - 1];
                            global.activePlaywrightPage = advertiserPage;
                            try {
                                await advertiserPage.bringToFront();
                            } catch (e) {}
                        }
                    }
                }
                logger("[Advertiser Flow] Completed advertiser website traversal successfully.");
            } else {
                logger("[WARNING] [Advertiser Flow] Could not find any valid link to click on target page to start advertiser flow.");
            }
        }

        logger("[SUCCESS] IMPRESSIONS COMPLETED. Flow finished successfully.");
        return true;
    } catch (e) {
        logger(`[ERROR] Playwright Automation Error: ${e.message}`);
        return false;
    } finally {
        global.activePlaywrightPage = null;
        if (browser) {
            try {
                await browser.close();
            } catch (e) {}
        }
    }
}

async function runAdsPowerAutomation(apiUrl, apiKey, proxy, customUa, activeOs, landingUrl, targetUrl, logger, stopCheck, mode = "automation", stayTimes = null) {
    const client = new AdsPowerClient(apiUrl, apiKey);
    let profileId = null;
    let created = false;
    
    try {
        let proxyConfig = null;
        if (proxy) {
            proxyConfig = {
                "proxy_soft": "other",
                "proxy_type": proxy.type,
                "proxy_host": proxy.host,
                "proxy_port": proxy.port
            };
            if (proxy.user) {
                proxyConfig.proxy_user = proxy.user;
                proxyConfig.proxy_password = proxy.password;
            }
        } else {
            proxyConfig = {
                "proxy_soft": "no_proxy"
            };
        }
        
        const uaString = customUa ? customUa : getRandomPresetUa(activeOs);
        const fingerprint = generateRealisticAdsPowerFingerprint(activeOs, uaString);
        
        const createV2Url = `${client.baseUrl}/api/v2/browser-profile/create`;
        const bodyV2 = {
            name: `auto_run_${Math.floor(Math.random() * 900) + 100}`,
            group_id: "0"
        };
        if (proxyConfig) {
            bodyV2.user_proxy_config = proxyConfig;
        }
        bodyV2.fingerprint_config = fingerprint;
        
        logger("Attempting to create AdsPower profile via V2 API...");
        let [success, code, data] = await HTTPClient.request(createV2Url, "POST", client._getHeaders(), bodyV2);
        
        if (success && typeof data === 'object' && data !== null && data.code === 0) {
            const resData = data.data || {};
            profileId = resData.profile_id || resData.id || resData.user_id;
            if (profileId) {
                created = true;
                logger(`Successfully created AdsPower profile (V2): ${profileId}`);
            }
        } else {
            logger(`[WARNING] V2 profile creation response: Success=${success}, Code=${code}, Data=${JSON.stringify(data)}`);
        }
        
        if (!profileId) {
            logger(`V2 creation failed. Attempting V1 profile creation fallback...`);
            const createV1Url = `${client.baseUrl}/api/v1/user/create`;
            const bodyV1 = {
                name: `auto_run_${Math.floor(Math.random() * 900) + 100}`,
                domain_name: "google.com",
                group_id: "0"
            };
            if (proxyConfig) {
                bodyV1.user_proxy_config = proxyConfig;
            }
            bodyV1.fingerprint_config = fingerprint;
            
            let [succV1, codeV1, dataV1] = await HTTPClient.request(createV1Url, "POST", client._getHeaders(), bodyV1);
            if (succV1 && typeof dataV1 === 'object' && dataV1 !== null && dataV1.code === 0) {
                const resData = dataV1.data || {};
                profileId = resData.id || resData.user_id || resData.profile_id;
                if (profileId) {
                    created = true;
                    logger(`Successfully created AdsPower profile (V1): ${profileId}`);
                }
            }
        }
        
        if (!profileId) {
            logger("Failed to create profile dynamically. Fetching existing profile list as fallback...");
            created = false;
            let pList = [];
            
            const v2ListUrl = `${client.baseUrl}/api/v2/browser-profile/list`;
            let [succList, cCode, listData] = await HTTPClient.request(v2ListUrl, "POST", client._getHeaders(), { page_size: 10 });
            if (succList && typeof listData === 'object' && listData !== null && listData.code === 0) {
                pList = (listData.data || {}).list || [];
            }
            
            if (pList.length === 0) {
                const v1ListUrl = `${client.baseUrl}/api/v1/user/list?page_size=10`;
                let [succListV1, cCodeV1, listDataV1] = await HTTPClient.request(v1ListUrl, "GET", client._getHeaders());
                if (succListV1 && typeof listDataV1 === 'object' && listDataV1 !== null && listDataV1.code === 0) {
                    pList = (listDataV1.data || {}).list || [];
                }
            }
            
            if (pList.length > 0) {
                const firstProfile = pList[0];
                profileId = firstProfile.profile_id || firstProfile.user_id;
                logger(`Using fallback AdsPower profile: ${profileId}`);
                
                const updateUrl = `${client.baseUrl}/api/v1/user/update`;
                const updateBody = { user_id: profileId };
                if (proxyConfig) {
                    updateBody.user_proxy_config = proxyConfig;
                }
                updateBody.fingerprint_config = fingerprint;
                await HTTPClient.request(updateUrl, "POST", client._getHeaders(), updateBody);
            }
        }
        
        if (!profileId) {
            logger("[ERROR] No profile ID available to automate. Both dynamic creation and fallback list returned empty.");
            return false;
        }

        if (mode === "creation") {
            logger(`[SUCCESS] Profile creation completed (Creation Mode). Profile ID: ${profileId}`);
            return true;
        }
        
        logger("Starting browser profile via AdsPower API...");
        const [startSuccess, startData] = await client.startProfile(profileId);
        if (!startSuccess || typeof startData !== 'object' || startData === null || startData.code !== 0) {
            logger(`[ERROR] Failed to start AdsPower profile: ${JSON.stringify(startData)}`);
            return false;
        }
        
        const wsEndpoint = ((startData.data || {}).ws || {}).puppeteer;
        if (!wsEndpoint) {
            logger("[ERROR] WebSocket devtools CDP endpoint not found in start response.");
            return false;
        }
        
        return await runPlaywrightFlow(wsEndpoint, landingUrl, targetUrl, uaString, logger, stopCheck, stayTimes);
        
    } finally {
        if (profileId) {
            if (mode === "automation") {
                const isPowerZone = stayTimes && stayTimes.powerZone === true;
                if (isPowerZone) {
                    logger(`⚡ Power Zone Enabled: Keeping AdsPower browser profile session open and NOT deleting profile (Profile ID: ${profileId}).`);
                } else {
                    logger("Closing AdsPower browser profile session...");
                    await client.stopProfile(profileId);
                    logger("Waiting 5 seconds for AdsPower browser lock release...");
                    await sleep(5000);
                    if (created) {
                        const delV2Url = `${client.baseUrl}/api/v2/browser-profile/delete`;
                        let [succDel, codeDel, dDel] = await HTTPClient.request(delV2Url, "POST", client._getHeaders(), { user_ids: [profileId] });
                        
                        if (!succDel || (typeof dDel === 'object' && dDel !== null && dDel.code !== 0)) {
                            const delV1Url = `${client.baseUrl}/api/v1/user/delete`;
                            await HTTPClient.request(delV1Url, "POST", client._getHeaders(), { user_ids: [profileId] });
                        }
                        logger("Successfully deleted temporary AdsPower profile.");
                    }
                }
            } else {
                logger(`[SUCCESS] Profile retained (Creation Mode). Profile ID: ${profileId}`);
            }
        }
    }
}

async function runKameleoAutomation(apiUrl, apiKey, proxy, customUa, activeOs, landingUrl, targetUrl, logger, stopCheck, mode = "automation", kameleoProxyType = "http", stayTimes = null) {
    const client = new KameleoClient(apiUrl, apiKey);
    let profileId = null;
    
    try {
        logger(`Searching fingerprints matching OS: ${activeOs}...`);
        const osMap = { "Windows": "windows", "Android": "android", "iOS": "ios", "macOS": "macos" };
        const osParam = osMap[activeOs] || "windows";
        const deviceType = (activeOs === "Android" || activeOs === "iOS") ? "mobile" : "desktop";
        
        // Fetch 100 matching fingerprints for uniqueness and choose one randomly
        const fingerprintUrl = `${client.baseUrl}/fingerprints?deviceType=${deviceType}&osFamily=${osParam}&limit=100`;
        let [success, code, data] = await HTTPClient.request(fingerprintUrl, "GET", client._getHeaders());
        
        let fingerprintId = "";
        if (!success || !Array.isArray(data) || data.length === 0) {
            logger("[ERROR] Failed to query Kameleo fingerprints. Using fallback default fingerprint ID.");
            fingerprintId = "555b894595b5cd242ead1533218a5ee93dd7c7ebfbff4dccb80fdb112f6cda27";
        } else {
            const randomFingerprint = data[Math.floor(Math.random() * data.length)];
            fingerprintId = randomFingerprint.id;
            logger(`Selected random Kameleo fingerprint ID: ${fingerprintId}`);
        }
            
        logger("Creating temporary Kameleo profile...");
        const createUrl = `${client.baseUrl}/profiles/new`;
        
        let proxyChoice = { value: "none" };
        if (proxy) {
            proxyChoice = {
                value: kameleoProxyType,
                extra: {
                    host: proxy.host,
                    port: parseInt(proxy.port, 10),
                    id: proxy.user || null,
                    secret: proxy.password || null
                }
            };
        }
            
        const createBody = {
            fingerprintId: fingerprintId,
            name: `auto_run_${Math.floor(Math.random() * 900) + 100}`,
            proxy: proxyChoice
        };
        
        let [createSuccess, createCode, createData] = await HTTPClient.request(createUrl, "POST", client._getHeaders(), createBody);
        if (!createSuccess || typeof createData !== 'object' || createData === null) {
            logger(`[ERROR] Failed to create Kameleo profile: ${JSON.stringify(createData)}`);
            return false;
        }
            
        profileId = createData.id;
        logger(`Kameleo Profile created: ${profileId}`);

        if (mode === "creation") {
            logger(`[SUCCESS] Profile creation completed (Creation Mode). Profile ID: ${profileId}`);
            return true;
        }
        
        logger("Starting browser profile via Kameleo API...");
        const [startSuccess, startData] = await client.startProfile(profileId);
        if (!startSuccess) {
            logger(`[ERROR] Failed to start Kameleo profile: ${JSON.stringify(startData)}`);
            return false;
        }
            
        const hostPort = client.baseUrl.replace("http://", "").replace("https://", "");
        const wsEndpoint = `ws://${hostPort}/playwright/${profileId}`;
        
        const uaString = customUa ? customUa : "";
        return await runPlaywrightFlow(wsEndpoint, landingUrl, targetUrl, uaString, logger, stopCheck, stayTimes);
        
    } finally {
        if (profileId) {
            if (mode === "automation") {
                const isPowerZone = stayTimes && stayTimes.powerZone === true;
                if (isPowerZone) {
                    logger(`⚡ Power Zone Enabled: Keeping Kameleo browser profile session open and NOT deleting profile (Profile ID: ${profileId}).`);
                } else {
                    logger("Closing Kameleo browser profile session...");
                    await client.stopProfile(profileId);
                    logger("Waiting 5 seconds for Kameleo browser lock release...");
                    await sleep(5000);
                    const delUrl = `${client.baseUrl}/profiles/${profileId}`;
                    await HTTPClient.request(delUrl, "DELETE", client._getHeaders());
                    logger("Successfully deleted temporary Kameleo profile.");
                }
            } else {
                logger(`[SUCCESS] Profile retained (Creation Mode). Profile ID: ${profileId}`);
            }
        }
    }
}

module.exports = {
    calculateBezierPoint,
    generateBezierPath,
    isValidContentLink,
    getRandomPresetUa,
    getWeightedOs,
    runAdsPowerAutomation,
    runKameleoAutomation,
    fillFormIfPresent
};
