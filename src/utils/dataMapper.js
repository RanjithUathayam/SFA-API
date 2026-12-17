/**
 * Maps the flat SQL result set to the Salesforce Product Upsert JSON structure.
 */

const TAX_REMAP = { "12.00": "18.00" };

function formatTax(val) {
    if (val == null) return null;
    const formatted = Number(val).toFixed(2);
    return TAX_REMAP[formatted] ?? formatted;
}

function mapToSalesforcePayload(rows) {
    if (!rows || rows.length === 0) return [];

    const map = new Map();

    for (const row of rows) {
        const code = row.ProductCode;

        if (!map.has(code)) {
            map.set(code, {
                Product: {
                    ProductCode     : row.ProductCode,
                    ProductName     : row.ProductName,
                    IsActive        : 1,
                    GroupCode       : row.ProductGroupCode,
                    ShortDesc       : row.ShortDesc,
                    DetailedDesc    : row.DetailedDesc,
                    CategoryName    : row.CategoryName,
                    StyleCode       : row.StyleCode,
                    SizeCode        : row.SizeCode,
                    DivisionCode    : row.DivisionCode,
                    UOM             : row.UOM,
                    AttributeSetName: row.AttributeSetName,
                    SizeGroup       : row.SizeGroup,
                    HSNCode         : row.HSNCode,
                    Brand           : row.Brand,
                    SalPackUn       : row.SalPackUn,
                    DfltWH          : 'ASRS',
                    Sku             : row.ProductCode,
                    Popularity      : 0,
                    HideItem        : 0,
                    SortBy          : 0,
                    PreBooking      : 1,
                },
                ProductColors        : [],
                ProductAttributes    : [],
                ProductTaxes         : [[]],
                ProductSubBrands     : [],
                ProductDefaults      : [],
                PROD_PRODUCTGROUP    : [],
                ProductGroupGroupping: []
            });
        }

        const product = map.get(code);

        if (row.ColorCode && !product.ProductColors.some(c => c.ColorCode === row.ColorCode)) {
            product.ProductColors.push({
                ColorCode  : row.ColorCode,
                ColorName  : row.ColorName,
                Color      : row.Color,
                IsActive   : row.ProductIsActive,
                Shade      : row.Shade,
                Min_Qty    : row.Min_Qty || 1,
                Max_Qty    : row.Max_Qty || 100000,
                IsCoreColor: row.IsCoreColor,
                ColorSortby: parseInt(row.ColorSort) 
            });
        }

        if (row.AttrVal && row.AttributeName) {
            const attrKey = `${row.AttributeName}_${row.AttrVal}`;
            if (!product.ProductAttributes.some(a => `${a.Attribute.AttributeName}_${a.AttrVal}` === attrKey)) {
                product.ProductAttributes.push({
                    AttrVal     : row.AttrVal,
                    IsActive    : row.ProductIsActive,
                    Attribute   : {
                        AttributeName      : row.AttributeName,
                        IsMainAttribute    : row.IsMainAttribute    ?? 1,
                        IsFilterApplicable : row.IsFilterApplicable ?? 1,
                        AttributeValType   : row.AttributeValType   ?? 1,
                        SortingVal         : row.AttrSortingVal     ?? 1,
                        IsActive           : 1
                    },
                    AttributeSet: { AttributeSetName: row.AttributeSetName, IsActive: 1 }
                });
            }
        }

        const taxes = product.ProductTaxes[0];
        if (row.TaxBelow2500 != null && !taxes.some(t => t.EvalExpression === 'Price < 2500'))
            taxes.push({ TaxPer: formatTax(row.TaxBelow2500), EvalExpression: 'Price < 2500' });
        if (row.TaxAbove2500 != null && !taxes.some(t => t.EvalExpression === 'Price >= 2500'))
            taxes.push({ TaxPer: formatTax(row.TaxAbove2500), EvalExpression: 'Price >= 2500' });

        if (row.SubBrandCode && product.ProductSubBrands.length === 0)
            product.ProductSubBrands.push({
                SubBrandCode: row.SubBrandCode, BPProductName: row.ProductName,
                DisplayName: row.ProductName, IsActive: row.ProductIsActive, SKU: null, AltSKU: null
            });

        if (product.ProductDefaults.length === 0)
            product.ProductDefaults.push({
                GroupCode: row.ProductGroupCode, StyleCode: row.StyleCode,
                SizeCode: row.SizeCode, ColorCode: row.ColorCode,
                IsActive: row.ProductIsActive, DivisionCode: row.DivisionCode
            });

        if (product.PROD_PRODUCTGROUP.length === 0)
            product.PROD_PRODUCTGROUP.push({ GroupCode: row.ProductGroupCode, IsActive: 1, SortingVal: 1 });

        if (product.ProductGroupGroupping.length === 0)
            product.ProductGroupGroupping.push({
                GroupingName: row.CategoryName, GroupCode: row.ProductGroupCode, IsActive: 1
            });
    }

    for (const product of map.values()) {
        if (!product.ProductAttributes || product.ProductAttributes.length === 0) {
            product.ProductAttributes.push({
                AttrVal: "Default", IsActive: 1,
                Attribute: {
                    AttributeName: "General", IsMainAttribute: 1,
                    IsFilterApplicable: 0, AttributeValType: 1, SortingVal: 1, IsActive: 1
                },
                AttributeSet: { AttributeSetName: product.Product.AttributeSetName, IsActive: 1 }
            });
        }
    }

    return Array.from(map.values());
}

// ─────────────────────────────────────────────────────────────────────────────
// PRICE LIST MAPPER
// ─────────────────────────────────────────────────────────────────────────────
function mapToPriceListPayload(sqlRows) {
    if (!sqlRows || sqlRows.length === 0) return [];

    const productMap = new Map();

    for (const row of sqlRows) {
        const productCode = row.ProductCode;
        const priceListId = row.PriceListID;
        const entryKey    = `${priceListId}_${row.PriceListCode ?? ''}`;

        if (!productMap.has(productCode)) {
            productMap.set(productCode, new Map());
        }

        const priceListMap = productMap.get(productCode);

        if (!priceListMap.has(entryKey)) {
            priceListMap.set(entryKey, {
                PriceListID  : priceListId,
                SubBrandCode : row.SubBrandCode      ?? null,
                BPProductName: row.BPProductName     ?? productCode,
                PriceLisCode : row.PriceListCode     ?? null,
                EffectiveFrom: row.EffectiveFrom     ?? new Date().toISOString().slice(0, 19),
                EffectiveTo  : row.EffectiveTo       ?? '2060-12-31T00:00:00',
                IsActive     : row.PriceListIsActive ?? 1,
                Prices       : []
            });
        }

        const entry = priceListMap.get(entryKey);
        if (!entry.Prices.some(p => p.PriceID === row.PriceID)) {
            entry.Prices.push({
                PriceListID: priceListId,
                PriceID    : row.PriceID      ?? null,
                BPCategory : row.BPCategory   ?? null,
                Price      : row.Price        ?? 0,
                MRP        : row.MRP          ?? 0,
                IsActive   : row.PriceIsActive ?? 1
            });
        }
    }

    const result = [];
    for (const [productCode, priceListMap] of productMap) {
        result.push({
            ProductCode: productCode,
            PriceList  : Array.from(priceListMap.values())
        });
    }
    return result;
}

function mapToImagePayload(sqlRows) {
    if (!sqlRows || sqlRows.length === 0) return [];
    return sqlRows.map(row => ({
        skuCode    : row.skuCode,
        ColorCode  : row.ColorCode,
        fileName   : row.fileName,
        Description: row.Description,
        base64Data : row.base64Data
    }));
}

const INDIA_STATE_NAMES = {
    'AN':'Andaman and Nicobar Islands','AP':'Andhra Pradesh','AR':'Arunachal Pradesh',
    'AS':'Assam','BR':'Bihar','CH':'Chandigarh','CG':'Chhattisgarh',
    'DN':'Dadra and Nagar Haveli and Daman and Diu','DL':'Delhi','GA':'Goa',
    'GJ':'Gujarat','HR':'Haryana','HP':'HimachalPradesh','JK':'Jammu and Kashmir',
    'JH':'Jharkhand','KA':'Karnataka','KL':'Kerala','LA':'Ladakh','LD':'Lakshadweep',
    'MP':'Madhya Pradesh','MH':'Maharashtra','MN':'Manipur','ML':'Meghalaya',
    'MZ':'Mizoram','NL':'Nagaland','OD':'Odisha','OR':'Odisha','PY':'Puducherry',
    'PB':'Punjab','RJ':'Rajasthan','SK':'Sikkim','TN':'Tamil Nadu','TS':'Telangana',
    'TR':'Tripura','UP':'UttarPradesh','UK':'Uttarakhand','UT':'Uttarakhand','WB':'WestBengal'
};

function resolveStateName(code) {
    if (!code) return null;
    return INDIA_STATE_NAMES[code.trim().toUpperCase()] ?? code;
}

const COUNTRY_NAMES = {
    'IN': 'India',
    'US': 'United States',
    'AE': 'United Arab Emirates',
    'SG': 'Singapore',
    'MY': 'Malaysia',
    'LK': 'Sri Lanka',
    'NP': 'Nepal',
    'BD': 'Bangladesh',
    'AU': 'Australia',
    'CA': 'Canada',
    'GB': 'United Kingdom'
};

function resolveCountryName(code) {
    if (!code) return null;
    return COUNTRY_NAMES[code.trim().toUpperCase()] ?? code;
}

function mapToSchemePayload(rows) {
    if (!rows || rows.length === 0) return [];
    const policyMap = new Map();

    for (const row of rows) {
        const policyId = row.PolicyID;
        if (!policyMap.has(policyId)) {
            policyMap.set(policyId, {
                Policy: {
                    PolicyNumber               : row.PolicyNumber,
                    Revision                   : row.Revision + 1,
                    PolicyID                   : row.PolicyID,
                    PolicyName                 : row.PolicyName,
                    SavingType                 : row.SavingType,
                    DiscountBasis              : row.DiscountBasis,
                    Applicability              : row.Applicability,
                    IsCustomerDefined          : row.IsCustomerDefined,
                    IsActive                   : row.IsActive,
                    DivisionCode               : row.DivisionCode,
                    FromDate                   : row.FromDate,
                    ToDate                     : row.ToDate,
                    AllowDiscountForAllProducts: row.AllowDiscountForAllProducts,
                    DiscountPer                : row.DiscountPer,
                    SC_BpCategoryMapping       : JSON.parse(row.SC_BpCategoryMapping),
                    StateMapping               : JSON.parse(row.StateMapping),
                    RoleMapping                : [{ "Role": "RBM" },{ "Role": "SE" }],
                    SC_BpExclution             : JSON.parse(row.SC_BpExclution),
                    SC_BpInclution             : [{ "BPCode": null }],
                    SC_ProductMapping          : JSON.parse(row.SC_ProductMapping),
                    SC_ProdGroupMapping        : JSON.parse(row.SC_ProdGroupMapping),
                    SC_ProdAlternate           : JSON.parse(row.SC_ProdAlternate),
                    SC_ProdGroupAlternate      : JSON.parse(row.SC_ProdGroupAlternate),
                    SC_Brand_Discount          : JSON.parse(row.SC_Brand_Discount),
                    SC_ProdGroupDirectDiscount : JSON.parse(row.SC_ProdGroupDirectDiscount),
                    SC_ProductDirectDiscount   : JSON.parse(row.SC_ProductDirectDiscount)
                }
            });
        }
    }
    return Array.from(policyMap.values());
}

// ─────────────────────────────────────────────────────────────────────────────
// BP MASTER MAPPER
// ─────────────────────────────────────────────────────────────────────────────

function safeParse(val) {
    if (val == null) return [];
    if (typeof val === 'object') return Array.isArray(val) ? val : [val];
    if (typeof val === 'string') {
        const t = val.trim();
        if (!t || t === 'null') return [];
        try { return JSON.parse(t); } catch { return []; }
    }
    return [];
}

function parseBillShipTo(val) {
    const rows = safeParse(val);
    return rows.map(r => ({
        BillShipID  : r.BillShipID,
        Type        : r.Type,
        DisplayName : r.DisplayName,
        LocationName: r.LocationName,
        Address: {
            Line1       : r.Line1        ?? '',
            Line2       : r.Line2        ?? '',
            Line3       : r.Line3        ?? '',
            IsDefault   : r.IsDefault    ?? 0,
            City        : r.City         ?? '',
            County      : r.County       ?? '',
            State       : resolveStateName(r.State)    ?? '',
            Country     : resolveCountryName(r.Country) ?? '',
            ZipCode     : r.ZipCode      ?? '',
            PhoneNumber : r.PhoneNumber  ?? '',
            MobileNumber: r.MobileNumber ?? '',
            Email       : r.Email        ?? '',
            GSTNo       : r.GSTNo        ?? '',
            IsActive    : r.IsActive     ?? 1,
            GstStatus   : r.GstStatus    ?? ''
        }
    }));
}

function mapToBPPayload(rows) {
    if (!rows || rows.length === 0) return { businessPartners: [] };

    const bpMap = new Map();

    for (const row of rows) {
        const bpCode = row.BPCode;
        let MST_MAP_BP_Division = JSON.parse(row.MST_MAP_BP_Division);
        if (!bpMap.has(bpCode)) {
            bpMap.set(bpCode, {
                BPCode          : row.BPCode,
                BPName          : row.BPName,
                DefaultCurrency : row.DefaultCurrency  ?? 'INR',
                IsActive        : row.IsActive         ?? 1,
                AllowCreditLimit: row.AllowCreditLimit ?? 0,
                DisplayName     : row.DisplayName      ?? row.BPName,
                BPCategory      : row.BPCategory       ?? '',
                BPGroupCode     : '',
                SR_BPCode       : row.SR_BPCode        ?? '',
                GradeOfBP       : row.GradeOfBP        ?? '',
                CustomerRemark  : row.CustomerRemark   ?? '',
                Latitude        : decimal(row.Latitude)         ?? 0.00,
                Longitude       : decimal(row.Longitude)        ?? 0.00,
                AreaCode        : row.AreaCode         ?? '',
                TwoYear         : false,
                BillShipTo          : [],
                Map_BpContactDetails    : [],
                Discount_BP_Division: JSON.parse(row.Discount_BP_Division),
                MST_MAP_BP_Division : MST_MAP_BP_Division.map(d => ({
                                        ...d,
                                        AutoApprovalCreditLimit   : decimal(d.AutoApprovalCreditLimit),
                                        AutoApprovalCreditLimitBal: decimal(d.AutoApprovalCreditLimitBal),
                                        CreditLimit               : decimal(d.CreditLimit),
                                        DiscountPer               : decimal(d.DiscountPer),
                                        ExcessPer                 : decimal(d.ExcessPer),
                                    })),
                MST_MAP_BP_Brand    : JSON.parse(row.MST_MAP_BP_Brand),
                MST_Map_BP_SubBrand : JSON.parse(row.MST_Map_BP_SubBrand)
            });
        }

        const bp = bpMap.get(bpCode);
        if (bp.BillShipTo.length === 0) {
            for (const entry of parseBillShipTo(row.BillShipTo)) {
                const isDup = bp.BillShipTo.some(
                    b => b.BillShipID === entry.BillShipID && b.Type === entry.Type
                );
                if (!isDup) bp.BillShipTo.push(entry);
            }
        }

        for (const c of safeParse(row.Map_BpContactDetails)) {
            const isDup = bp.Map_BpContactDetails.some(
                x => x.ContactPersonID === c.ContactPersonID && x.DivisionCode === c.DivisionCode
            );
            if (!isDup) bp.Map_BpContactDetails.push(c);
        }
    }

    return { businessPartners: Array.from(bpMap.values()) };
}

function decimal(val) {
    return Number(val ?? 0).toFixed(2);
}

// ── Legacy helpers ────────────────────────────────────────────────────────────
function groupByProduct(rows) {
    const map = {};
    for (const row of rows) {
        if (!map[row.ProductCode]) map[row.ProductCode] = { base: row, colors: [], taxes: [] };
        if (row.ColorCode && !map[row.ProductCode].colors.some(c => c.ColorCode === row.ColorCode))
            map[row.ProductCode].colors.push({ ColorCode: row.ColorCode, ColorName: row.ColorName, Color: row.Color, IsActive: 1, Shade: row.Shade, Min_Qty: row.Min_Qty || 1, Max_Qty: row.Max_Qty || 100000, IsCoreColor: row.IsCoreColor });
        if (row.TaxBelow2500 !== null) map[row.ProductCode].taxes.push({ TaxPer: formatTax(row.TaxBelow2500), EvalExpression: "Price < 2500" });
        if (row.TaxAbove2500 !== null) map[row.ProductCode].taxes.push({ TaxPer: formatTax(row.TaxAbove2500), EvalExpression: "Price >= 2500" });
    }
    return Object.values(map);
}

function buildPayload(product) {
    const r = product.base;
    return {
        Product: { ProductCode: r.ProductCode, ProductName: r.ProductName, IsActive: r.ProductIsActive, GroupCode: r.ProductGroupCode, ShortDesc: r.ShortDesc, DetailedDesc: r.DetailedDesc, CategoryName: r.CategoryName, StyleCode: r.StyleCode, SizeCode: r.SizeCode, DivisionCode: r.DivisionCode, UOM: r.UOM, AttributeSetName: r.AttributeSetName, SizeGroup: r.SizeGroup, HSNCode: r.HSNCode, Brand: r.Brand, SalPackUn: r.SalPackUn, DfltWH: r.DfltWH, Sku: r.ProductCode, Popularity: 0, HideItem: 0, SortBy: 0, PreBooking: 1, Tag: r.ProductName },
        ProductColors       : product.colors,
        ProductTaxes        : [product.taxes],
        ProductSubBrands    : [{ SubBrandCode: r.SubBrandCode, BPProductName: r.ProductName, DisplayName: r.ProductName, IsActive: 1, SKU: null, AltSKU: null }],
        ProductDefaults     : [{ GroupCode: r.ProductGroupCode, StyleCode: r.StyleCode, SizeCode: r.SizeCode, ColorCode: product.colors[0]?.ColorCode || null, IsActive: 1, DivisionCode: r.DivisionCode }],
        PROD_PRODUCTGROUP   : [{ GroupCode: r.ProductGroupCode, IsActive: 1, SortingVal: 1 }],
        ProductGroupGroupping: [{ GroupingName: r.CategoryName, GroupCode: r.ProductGroupCode, IsActive: 1 }]
    };
}


function mapToStockPayload(rows) {
    if (!rows || rows.length === 0) return [];

    return rows.map(row => ({
        ProductMappingId             : String(row.ProductMappingId),
        ProductCode                  : row.ProductCode,
        ColorCode                    : row.ColorCode,
        AttributeValue               : row.AttributeValue,
        StyleCode                    : row.StyleCode,
        Size                         : row.Size,
        StockQuantity                : Number(row.StockQuantity),
        Type                         : row.Type,
        IsActive                     : Boolean(row.IsActive),
        StockHighlightMessageDetails : row.StockHighlightMessageDetails,
        StockMessage                 : row.StockMessage
    }));
}

function formatDateOnly(value) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function formatDateTime(value) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');
    const millis = String(date.getMilliseconds()).padStart(3, '0');
    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}.${millis}`;
}

function toNumber(value) {
    if (value == null || value === '') return null;
    const num = Number(value);
    return Number.isNaN(num) ? null : num;
}

function mapToOutstandingPayload(rows) {
    if (!rows || rows.length === 0) return [];

    return rows.map(row => ({
        DivisionCode    : row.DivisionCode ?? null,
        DivisionName    : row.DivisionName ?? null,
        Brand           : row.Brand ?? null,
        DocType         : row.DocType ?? null,
        InvoiceNo       : row.InvoiceNo == null ? null : Number(row.InvoiceNo),
        InvoiceDate     : formatDateOnly(row.InvoiceDate),
        DueDate         : formatDateTime(row.DueDate),
        CardCode        : row.CardCode ?? null,
        CardName        : row.CardName ?? null,
        City            : row.City ?? null,
        STATE           : row.STATE ?? null,
        DocumentRemarks : row.DocumentRemarks ?? null,
        OverdueDays     : row.OverdueDays == null ? 0 : Number(row.OverdueDays),
        OverdueDate     : formatDateTime(row.OverdueDate),
        DocumentValue   : toNumber(row.DocumentValue),
        BalanceToBePaid : toNumber(row.BalanceToBePaid),
        BatchEnd        : Boolean(row.BatchEnd)
    }));
}

// mssql reads SQL datetime values as UTC, so the ISO string holds the SAP value as-is
// → "2026-09-08T00:00:00" (InvoiceAPI format)
function formatSapDateTime(value) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime()) || date.getUTCFullYear() <= 1900) return null;
    return date.toISOString().slice(0, 19);
}

// Returns [{ key: DocEntry, docNum, invoice }] — key/docNum are for status tracking only;
// `invoice` is the object that goes inside { InvoiceHeader: [...] }
function mapToInvoicePayload(rows) {
    if (!rows || rows.length === 0) return [];

    return rows.map(row => ({
        key   : String(row.DocEntry),
        docNum: row.DocNum,
        invoice: {
            SaleOrderNumber : row.SaleOrderNumber ?? '',
            DivisionName      : row.DivisionName ?? '',
            DocEntry          : row.DocEntry ?? '',
            Cardcode          : row.Cardcode,
            CardName          : row.CardName,
            DocNum            : Number(row.DocNum),
            DocDate           : formatSapDateTime(row.DocDate),
            DocDueDate        : formatSapDateTime(row.DocDueDate),
            DocTotal          : toNumber(row.DocTotal) ?? 0,
            DocDiscount       : toNumber(row.DocDiscount) ?? 0,
            TaxAmount         : toNumber(row.TaxAmount) ?? 0,
            Brand             : row.Brand ?? '',
            IRNNo             : row.IRNNo ?? '',
            EwayBillNo        : row.EwayBillNo ?? '',
            OrderRemarks      : row.OrderRemarks ?? '',
            CustomerReference : row.CustomerReference ?? '',
            TransporterName   : row.TransporterName ?? '',
            Destination       : row.Destination ?? '',
            Lrno              : row.Lrno ?? '',
            LrDate            : formatSapDateTime(row.LrDate),
            LrWgt             : toNumber(row.LrWgt) ?? 0,
            LRPassType        : row.LRPassType ?? '',
            FreightAmount     : toNumber(row.FreightAmount) ?? 0,
            TotalQuantity     : toNumber(row.TotalQuantity) ?? 0,
            AreaCode          : row.AreaCode ?? '',
            NoofBundle        : String(row.NoofBundle ?? 0),
            RoundDif          : toNumber(row.RoundDif) ?? 0,
            BilltoID          : row.BilltoID ?? '',
            ShiptoID          : row.ShiptoID ?? '',
            GSTIN             : row.GSTIN ?? '',
            DocType           : row.DocType ?? 'I',
            InvoiceDetail     : (row.Lines || []).map(l => ({
                LineNum             : Number(l.LineNum),
                Itemcode            : l.Itemcode,
                CatalogName         : l.CatalogName ?? '',
                HSNCODE             : l.HSNCODE ?? '',
                Style               : l.Style ?? '',
                Size                : l.Size ?? '',
                ColorCode           : l.ColorCode ?? '',
                PriceBeforeDisc     : toNumber(l.PriceBeforeDisc) ?? 0,
                Price               : toNumber(l.Price) ?? 0,
                Quantity            : toNumber(l.Quantity) ?? 0,
                PackageQuantity     : toNumber(l.PackageQuantity) ?? 0,
                MRP                 : toNumber(l.MRP) ?? 0,
                DiscPrcnt           : toNumber(l.DiscPrcnt) ?? 0,
                DiscountAmount      : toNumber(l.DiscountAmount) ?? 0,
                TaxCode             : l.TaxCode ?? '',
                TaxPer              : toNumber(l.TaxPer) ?? 0,
                TaxAmount           : toNumber(l.TaxAmount) ?? 0,
                LineTotalWithoutTax : toNumber(l.LineTotalWithoutTax) ?? 0,
                LineTotalWithTax    : toNumber(l.LineTotalWithTax) ?? 0
            }))
        }
    }));
}

// Returns [{ key: DocEntry, docNum, saleReturn }] — key/docNum are for status tracking only;
// `saleReturn` is the object that goes inside { SyncMethod, SaleReturnHeader: [...] }
function mapToSaleReturnPayload(rows) {
    if (!rows || rows.length === 0) return [];

    const status     = process.env.SF_SALERETURN_STATUS      || 'Draft';
    const namePrefix = process.env.SF_SALERETURN_NAME_PREFIX ?? 'SR-';
    const employeeId = process.env.SF_SALERETURN_DEFAULT_EMPLOYEE_ID || '';

    return rows.map(row => ({
        key   : String(row.DocEntry),
        docNum: row.DocNum,
        saleReturn: {
            cardCode     : row.cardCode,
            divisionCode : row.divisionCode ?? '',
            documentDate : row.documentDate,
            totalAmount  : toNumber(row.totalAmount) ?? 0,
            remarks      : row.remarks ?? '',
            status,
            name         : `${namePrefix}${row.DocNum}`,
            returnType   : '',
            DocType      : String(row.DocType ?? '14'),
            DocEntry     : Number(row.DocEntry),
            DocNum       : Number(row.DocNum),
            EmployeeId   : employeeId,
            SaleReturnDetails: (row.Lines || []).map(l => ({
                Itemcode    : l.Itemcode,
                CatalogName : l.CatalogName ?? '',
                ColorCode   : l.ColorCode ?? '',
                Size        : l.Size ?? '',
                Style       : l.Style ?? '',
                Quantity    : toNumber(l.Quantity) ?? 0,
                Price       : toNumber(l.Price) ?? 0,
                TaxAmount   : toNumber(l.TaxAmount) ?? 0
            }))
        }
    }));
}

// SyncMethod is a fixed flag expected by SaleReturnAPI (1 in the reference request)
function buildSaleReturnBody(items) {
    return {
        SyncMethod      : parseInt(process.env.SF_SALERETURN_SYNC_METHOD, 10) || 1,
        SaleReturnHeader: items.map(i => i.saleReturn)
    };
}

// NewBpAcknowledgementAPI. Key spelling is the API's own: "SaleForceId"
// everywhere except NewBP_Division, which uses "SalesForceId".
function mapToNewBpAcknowledgementPayload(rows) {
    return (rows || []).map(row => ({
        key: row.BPCode,
        bp : {
            SaleForceId        : (row.SfaBpId || '').trim(),
            BPCode             : row.BPCode,
            NewBPContactDetails: safeParse(row.Contacts),
            NewBPContactAddress: safeParse(row.Addresses),
            NewBP_Division     : row.SfaDivisionId
                ? [{ SalesForceId: row.SfaDivisionId, ExternalId: String(row.DivisionExternalId ?? '') }]
                : []
        }
    }));
}

module.exports = {
    mapToNewBpAcknowledgementPayload,
    mapToSalesforcePayload,
    mapToPriceListPayload,
    mapToImagePayload,
    mapToSchemePayload,
    mapToBPPayload,
    groupByProduct,
    buildPayload,
    mapToStockPayload,
    mapToOutstandingPayload,
    mapToInvoicePayload,
    mapToSaleReturnPayload,
    buildSaleReturnBody
};
