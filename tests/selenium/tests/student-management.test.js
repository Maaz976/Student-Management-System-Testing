
const { Builder, By, until } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');
const fs = require('fs');
const path = require('path');

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || 'admin123';

let driver;

async function createBrowser() {
    const options = new chrome.Options();

    // Use Brave locally when available; GitHub Actions can use Chrome.
    const bravePath = process.env.BRAVE_BINARY || '/usr/bin/brave-browser';

    if (fs.existsSync(bravePath)) {
        options.setChromeBinaryPath(bravePath);
    }

    options.addArguments('--no-sandbox');
    options.addArguments('--disable-dev-shm-usage');

    if (process.env.HEADLESS === '1') {
        options.addArguments('--headless=new');
    }

    return await new Builder()
        .forBrowser('chrome')
        .setChromeOptions(options)
        .build();
}

async function login(username = ADMIN_USER, password = ADMIN_PASS) {
    await driver.findElement(By.id('username')).sendKeys(username);
    await driver.findElement(By.id('password')).sendKeys(password);
    await driver.findElement(By.css('#login-form button[type="submit"]')).click();
}

async function saveScreenshot(fileName) {
    const screenshot = await driver.takeScreenshot();
    const screenshotPath = path.join(__dirname, '..', 'screenshots', fileName);

    fs.writeFileSync(screenshotPath, screenshot, 'base64');
    console.log(`Screenshot saved: ${screenshotPath}`);
}

describe('Student Management System - Selenium Tests', () => {
    beforeEach(async () => {
        driver = await createBrowser();
        await driver.manage().window().setRect({
            width: 1366,
            height: 900
        });

        await driver.get(BASE_URL);

        await driver.wait(
            until.elementIsVisible(
                driver.findElement(By.id('login-page'))
            ),
            15000
        );
    });

    afterEach(async () => {
        if (driver) {
            try {
                await driver.close();
            }
            catch (error) {
                // The window may already have been closed.
            }

            try {
                await driver.quit();
            }
            catch (error) {
                // The WebDriver session may already have ended.
            }

            driver = null;
        }
    });

    test('TC-S01: Valid administrator login', async () => {
        await login();

        const dashboard = await driver.wait(
            until.elementIsVisible(
                driver.findElement(By.id('app-page'))
            ),
            10000
        );

        const adminName = await driver.findElement(By.id('admin-name')).getText();

        expect(await dashboard.isDisplayed()).toBe(true);
        expect(adminName.trim().length).toBeGreaterThan(0);

        console.log('TC-S01 PASSED: Administrator logged in successfully.');

        await saveScreenshot('TC-S01-valid-login.png');
    });

    test('TC-S02: Invalid administrator login', async () => {
        await login('invalid-user', 'wrong-password');

        const errorElement = await driver.wait(
            until.elementIsVisible(
                driver.findElement(By.id('login-error'))
            ),
            10000
        );

        const errorMessage = await errorElement.getText();

        expect(errorMessage.trim().length).toBeGreaterThan(0);

        const dashboard = await driver.findElement(By.id('app-page'));

        expect(await dashboard.isDisplayed()).toBe(false);

        console.log(`TC-S02 PASSED: Invalid login rejected. Message: ${errorMessage}`);

        await saveScreenshot('TC-S02-invalid-login.png');
    });

    test('TC-S03: Create a student and verify the students table', async () => {
        await login();

        await driver.wait(
            until.elementIsVisible(
                driver.findElement(By.id('app-page'))
            ),
            10000
        );

        await driver.findElement(
            By.css('.nav-item[data-page="students"]')
        ).click();

        await driver.wait(
            until.elementIsVisible(
                driver.findElement(By.id('page-students'))
            ),
            10000
        );

        await driver.findElement(By.id('btn-add-student')).click();

        await driver.wait(
            until.elementIsVisible(
                driver.findElement(By.id('student-modal'))
            ),
            10000
        );

        const uniqueId = Date.now();
        const studentName = `Selenium Student ${uniqueId}`;
        const rollNumber = `SEL-${uniqueId}`;

        await driver.findElement(
            By.name('fullName')
        ).sendKeys(studentName);

        const classField = await driver.findElement(By.name('class'));
        const sectionField = await driver.findElement(By.name('section'));

        await classField.sendKeys('Class 10');
        await sectionField.sendKeys('A');

        await driver.findElement(
            By.name('rollNumber')
        ).sendKeys(rollNumber);

        await driver.findElement(
            By.name('email')
        ).sendKeys(`selenium${uniqueId}@example.com`);

        const formState = await driver.executeScript(`
    const form = document.getElementById('student-form');

    return {
        isValid: form.checkValidity(),
        fields: Array.from(form.elements)
            .filter(field => field.willValidate)
            .map(field => ({
                name: field.name,
                value: field.value,
                required: field.required,
                valid: field.validity.valid,
                message: field.validationMessage
            }))
    };
`);

        console.log(
            'Student form validation:',
            JSON.stringify(formState, null, 2)
        );

        const classState = formState.fields.find(
            field => field.name === 'class'
        );

        const sectionState = formState.fields.find(
            field => field.name === 'section'
        );

        expect(classState.value).toBe('10');
        expect(sectionState.value).toBe('A');
        expect(formState.isValid).toBe(true);

        await driver.findElement(
            By.id('save-student-btn')
        ).click();

        // Wait until the application closes the modal after saving.
        await driver.wait(
            until.elementIsNotVisible(
                driver.findElement(By.id('student-modal'))
            ),
            10000
        );

        // Wait for the new student to appear in the reloaded table.
        const studentFound = await driver.wait(async () => {
            const rows = await driver.findElements(
                By.css('#students-tbody tr')
            );

            for (const row of rows) {
                const rowText = await row.getText();

                if (rowText.includes(rollNumber) &&
                    rowText.includes(studentName)) {
                    return true;
                }
            }

            return false;
        }, 15000);

        expect(studentFound).toBe(true);

        console.log(
            `TC-S03 PASSED: Student "${studentName}" created and verified.`
        );

        await saveScreenshot('TC-S03-create-student.png');
    });
});
