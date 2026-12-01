import { expect, test, type Page } from "@playwright/test";

async function query(page: Page, chassisNumber: string) {
  await page.getByLabel("車台番号").fill(chassisNumber);
  await page.getByRole("button", { name: "リコール情報を確認" }).click();
}

const result = (page: Page) => page.getByRole("region", { name: "照会結果" });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("1. 車種とサンプル車両を選択すると、車台番号が自動入力される", async ({ page }) => {
  await page.getByLabel("車種").selectOption("クラウン");
  await page.getByLabel("サンプル車両").selectOption({ label: "クラウン サンプル車両001" });
  await expect(page.getByLabel("車台番号")).toHaveValue("AZSH32-9900003");
});

test("2. 未改修の車両を照会すると「リコール対象・未改修あり」と表示される", async ({ page }) => {
  await query(page, "MXPL10-9900001");
  await expect(result(page).getByText("リコール対象・未改修あり", { exact: true })).toBeVisible();
});

test("3. 改修済みの車両を照会すると「リコール対象・すべて改修済み」と表示される", async ({ page }) => {
  await query(page, "MXPL10-9900002");
  await expect(result(page).getByText("リコール対象・すべて改修済み", { exact: true })).toBeVisible();
});

test("4. リコール対象外の登録車両を照会すると「登録車両・対象リコールなし」と表示される", async ({ page }) => {
  await query(page, "MXPC10-9900005");
  await expect(result(page).getByText("登録車両・対象リコールなし", { exact: true })).toBeVisible();
});

test("5. 未登録の車台番号を照会すると「該当車両なし」と表示される", async ({ page }) => {
  await query(page, "ZZZZ00-0000000");
  await expect(result(page).getByText("該当車両なし", { exact: true })).toBeVisible();
});

test("6. 未入力の場合に入力エラーが表示される", async ({ page }) => {
  await query(page, "");
  await expect(page.getByRole("alert")).toContainText("入力エラー");
  await expect(page.getByRole("alert")).toContainText("車台番号を入力してください。");
});

test("7. 不正な形式の車台番号を入力すると入力エラーが表示される", async ({ page }) => {
  for (const [input, message] of [
    ["MXPL109900001", "車台番号にハイフン（-）を含めてください。"],
    ["-9900001", "ハイフンの前と後ろの両方に文字を入力してください。"],
    ["MXPL10-", "ハイフンの前と後ろの両方に文字を入力してください。"],
    ["MXPL10-990000１", "車台番号は半角英数字とハイフンで入力してください。"],
  ]) {
    await query(page, input);
    await expect(page.getByRole("alert")).toContainText("入力エラー");
    await expect(page.getByRole("alert")).toContainText(message);
  }
});

test("8. 小文字と前後空白を含む入力が正規化され、照会できる", async ({ page }) => {
  await query(page, "  mxpl10-9900001  ");
  await expect(result(page).getByText("リコール対象・未改修あり", { exact: true })).toBeVisible();
  await expect(result(page).getByText("MXPL10-9900001", { exact: true })).toBeVisible();
});

test("9. 未改修のリコールがある車両で、注目部位が（未改修）と表示される", async ({ page }) => {
  await query(page, "MXPL10-9900001");
  await expect(result(page).getByText("注目部位：乗車装置（シートベルト）（未改修）", { exact: true })).toBeVisible();
});

test("10. 改修済みの車両で、注目部位が（改修済み）と表示される", async ({ page }) => {
  await query(page, "MXPL10-9900002");
  await expect(result(page).getByText("注目部位：乗車装置（シートベルト）（改修済み）", { exact: true })).toBeVisible();
});

test("11. 「全体表示」を押すと、注目部位の表示が消える", async ({ page }) => {
  await query(page, "AXAP64-9900004");
  const focus = result(page).getByText(/^注目部位：/);
  await expect(focus).toHaveText("注目部位：電気装置（モータ制御用コンピュータ）（未改修）");
  await page.getByRole("button", { name: "全体表示" }).click();
  await expect(focus).toHaveCount(0);
});

test("「全体表示」のあと「3Dで部位を見る」を押すと、注目部位の表示が戻る", async ({ page }) => {
  await query(page, "MXPL10-9900001");
  await page.getByRole("button", { name: "全体表示" }).click();
  await expect(result(page).getByText(/^注目部位：/)).toHaveCount(0);
  await page.getByRole("button", { name: /^3Dで部位を見る/ }).click();
  await expect(result(page).getByText("注目部位：乗車装置（シートベルト）（未改修）", { exact: true })).toBeVisible();
});

test("12. 「該当車両なし」の場合、3D車両ビューが表示されない", async ({ page }) => {
  await query(page, "ZZZZ00-0000000");
  await expect(result(page).getByText("該当車両なし", { exact: true })).toBeVisible();
  await expect(page.getByText("3D車両ビュー")).toHaveCount(0);
});

test("3Dモデルを読み込めない場合は「3D表示を利用できません」と表示し、文字の照会結果は表示する", async ({ page }) => {
  await page.route("**/*.glb", (route) => route.abort());
  await query(page, "MXPL10-9900001");
  await expect(result(page).getByText("3D表示を利用できません", { exact: true })).toBeVisible();
  await expect(result(page).getByText("リコール対象・未改修あり", { exact: true })).toBeVisible();
  await expect(result(page).getByText("未改修", { exact: true })).toBeVisible();
});
