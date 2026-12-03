import { google } from "googleapis";

// Parse the private key properly, handling both formats
function parsePrivateKey(key: string | undefined): string | undefined {
  if (!key) return undefined;

  // If the key contains literal \\n strings, replace them with actual newlines
  const parsedKey = key.replace(/\\n/g, "\n");

  // Ensure the key has proper BEGIN and END markers
  if (!parsedKey.includes("-----BEGIN PRIVATE KEY-----")) {
    console.error("Invalid private key format: missing BEGIN marker");
  }

  return parsedKey;
}

const auth = new google.auth.GoogleAuth({
  credentials: {
    client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    private_key: parsePrivateKey(process.env.GOOGLE_PRIVATE_KEY),
  },
  scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});

const sheets = google.sheets({ version: "v4", auth });

const sheetIdCache = new Map<string, Map<string, number>>();

async function getSheetIdByName(
  spreadsheetId: string,
  sheetName: string
): Promise<number> {
  const cachedForSpreadsheet = sheetIdCache.get(spreadsheetId);
  const cached = cachedForSpreadsheet?.get(sheetName);
  if (typeof cached === "number") return cached;

  const res = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: "sheets(properties(sheetId,title))",
  });

  const found = res.data.sheets?.find(
    (s) => s.properties?.title === sheetName
  )?.properties?.sheetId;

  if (typeof found !== "number") {
    throw new Error(`Sheet not found: ${sheetName}`);
  }

  const map = cachedForSpreadsheet ?? new Map<string, number>();
  map.set(sheetName, found);
  sheetIdCache.set(spreadsheetId, map);

  return found;
}

export async function getSheetValues(
  spreadsheetId: string,
  range: string
): Promise<string[][]> {
  try {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range,
    });

    const values = response.data.values ?? [];
    return values.map((row) => row.map((cell) => String(cell ?? "")));
  } catch (error) {
    console.error("Error reading sheet:", error);
    throw error;
  }
}

export async function appendToSheet(
  spreadsheetId: string,
  range: string,
  values: (string | number | null)[][]
) {
  try {
    const response = await sheets.spreadsheets.values.append({
      spreadsheetId,
      range,
      valueInputOption: "RAW",
      requestBody: {
        values,
      },
    });
    return response.data;
  } catch (error) {
    console.error("Error appending to sheet:", error);
    throw error;
  }
}

export async function updateSheetValues(
  spreadsheetId: string,
  range: string,
  values: (string | number)[][]
) {
  try {
    const response = await sheets.spreadsheets.values.update({
      spreadsheetId,
      range,
      valueInputOption: "RAW",
      requestBody: { values },
    });
    return response.data;
  } catch (error) {
    console.error("Error updating sheet:", error);
    throw error;
  }
}

export async function deleteSheetRowByNumber(
  spreadsheetId: string,
  sheetName: string,
  rowNumber1Based: number
) {
  if (!Number.isFinite(rowNumber1Based) || rowNumber1Based < 1) {
    throw new Error("Invalid row number");
  }

  const sheetId = await getSheetIdByName(spreadsheetId, sheetName);

  // Google Sheets API uses 0-based, end-exclusive indices.
  const startIndex = rowNumber1Based - 1;
  const endIndex = rowNumber1Based;

  try {
    const response = await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId,
                dimension: "ROWS",
                startIndex,
                endIndex,
              },
            },
          },
        ],
      },
    });

    return response.data;
  } catch (error) {
    console.error("Error deleting sheet row:", error);
    throw error;
  }
}

/**
 * Makes sure a tab exists in the spreadsheet; creates it with a header row if not.
 */
export async function ensureSheetTab(
  spreadsheetId: string,
  sheetName: string,
  headers: string[]
): Promise<void> {
  try {
    await getSheetIdByName(spreadsheetId, sheetName);
    return;
  } catch (error) {
    if (!(error instanceof Error) || !error.message.startsWith("Sheet not found")) throw error;
  }

  const res = await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [{ addSheet: { properties: { title: sheetName, gridProperties: { frozenRowCount: 1 } } } }],
    },
  });
  const newId = res.data.replies?.[0]?.addSheet?.properties?.sheetId;
  if (typeof newId === "number") {
    const map = sheetIdCache.get(spreadsheetId) ?? new Map<string, number>();
    map.set(sheetName, newId);
    sheetIdCache.set(spreadsheetId, map);
  }
  await updateSheetValues(spreadsheetId, `'${sheetName}'!A1`, [headers]);
}
