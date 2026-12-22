package com.ktt.finance;

import com.ktt.audit.AuditService;
import com.ktt.common.ApiException;
import com.ktt.common.IdNames;
import com.ktt.common.Money;
import com.ktt.common.PageResult;
import com.ktt.common.SqlValues;
import com.ktt.common.Texts;
import com.ktt.common.UserNames;
import com.ktt.contract.Contract;
import com.ktt.contract.ContractMilestone;
import com.ktt.contract.ContractService;
import com.ktt.customer.Customer;
import com.ktt.docnum.DocNumberService;
import com.ktt.finance.FinanceDtos.AgingRow;
import com.ktt.finance.FinanceDtos.BillingNoteRequest;
import com.ktt.finance.FinanceDtos.CreditNoteRequest;
import com.ktt.finance.FinanceDtos.DocLink;
import com.ktt.finance.FinanceDtos.FromContractRequest;
import com.ktt.finance.FinanceDtos.InvoiceRequest;
import com.ktt.finance.FinanceDtos.ItemDto;
import com.ktt.finance.FinanceDtos.ItemInput;
import com.ktt.finance.FinanceDtos.PaymentRequest;
import com.ktt.finance.FinanceDtos.Receivables;
import com.ktt.finance.FinanceDtos.SalesDocDto;
import com.ktt.finance.FinanceDtos.SalesDocRow;
import com.ktt.project.Project;
import com.ktt.project.ProjectService;
import com.ktt.security.CurrentUser;
import com.ktt.security.Perm;
import com.ktt.settings.AppSettings;
import io.quarkus.hibernate.orm.panache.PanacheQuery;
import io.quarkus.panache.common.Page;
import io.quarkus.panache.common.Parameters;
import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.transaction.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * เอกสารการเงินฝั่งขาย
 * <pre>
 * งวดงาน (ready) ──► ใบแจ้งหนี้ draft ──ออกเอกสาร──► issued ──รับชำระ──► partial / paid
 *                                                     │            └─► ออกใบเสร็จ (/ใบกำกับภาษี) อัตโนมัติ
 *                                                     └─► รวมหลายใบเป็นใบวางบิล
 * ใบกำกับภาษี (ใบแจ้งหนี้/ใบกำกับภาษี, ใบเสร็จ/ใบกำกับภาษี) ──► ใบลดหนี้
 * </pre>
 * เลขที่เอกสารออกตอนกด "ออกเอกสาร" (ฉบับร่างยังไม่มีเลข) เพื่อให้เลขใบกำกับภาษีเรียงต่อเนื่องไม่มีช่องว่าง
 * เอกสารที่ออกแล้วแก้ไขไม่ได้ ต้องยกเลิก (void) แล้วออกใหม่ หรือออกใบลดหนี้
 */
@ApplicationScoped
public class SalesDocService {

    private static final Set<Integer> WHT = Set.of(0, 1, 2, 3, 5);

    @Inject
    CurrentUser currentUser;

    @Inject
    AuditService audit;

    @Inject
    DocNumberService docNumbers;

    @Inject
    ProjectService projects;

    @Inject
    ContractService contracts;

    @Inject
    AppSettings settings;

    @Inject
    EntityManager em;

    // ================================================================= access

    @Transactional(Transactional.TxType.MANDATORY)
    public SalesDoc requireVisible(UUID id) {
        SalesDoc d = id == null ? null : SalesDoc.findById(id);
        if (d == null || !currentUser.can(Perm.FINANCE_READ)) {
            throw ApiException.notFound("ไม่พบเอกสาร");
        }
        if (d.projectId != null) {
            Project p = Project.findById(d.projectId);
            if (p == null || !projects.canSee(p)) {
                throw ApiException.notFound("ไม่พบเอกสาร");
            }
        }
        return d;
    }

    private SalesDoc requireWritable(UUID id) {
        requireWrite();
        return requireVisible(id);
    }

    private void requireWrite() {
        currentUser.requireAny("คุณไม่มีสิทธิ์ออกเอกสารการเงิน", Perm.FINANCE_WRITE);
    }

    // ================================================================= query

    @Transactional
    public PageResult<SalesDocRow> list(String type, String status, String q, UUID customerId, UUID projectId,
                                        UUID contractId, boolean openOnly, int page, int size) {
        StringBuilder w = new StringBuilder("1 = 1");
        Parameters p = new Parameters();
        if (!currentUser.can(Perm.PROJECT_READ_ALL)) {
            w.append(" and (projectId is null or projectId in :visibleProjects)");
            p.and("visibleProjects", projects.visibleProjectIds());
        }
        if (type != null && !type.isBlank()) {
            if ("invoices".equals(type)) {
                w.append(" and docType in ('invoice', 'invoice_tax')");
            } else if ("receipts".equals(type)) {
                w.append(" and docType in ('receipt', 'tax_receipt')");
            } else {
                w.append(" and docType = :type");
                p.and("type", type);
            }
        }
        if (status != null && !status.isBlank()) {
            w.append(" and status = :status");
            p.and("status", status);
        }
        if (openOnly) {
            w.append(" and status in ('issued', 'partial')");
        }
        if (q != null && !q.isBlank()) {
            w.append(" and (lower(docNo) like :q or lower(customerName) like :q)");
            p.and("q", "%" + q.trim().toLowerCase() + "%");
        }
        if (customerId != null) {
            w.append(" and customerId = :customer");
            p.and("customer", customerId);
        }
        if (projectId != null) {
            w.append(" and projectId = :project");
            p.and("project", projectId);
        }
        if (contractId != null) {
            w.append(" and contractId = :contract");
            p.and("contract", contractId);
        }
        PanacheQuery<SalesDoc> query = SalesDoc.find(w.toString(),
                Sort.descending("docDate").and("createdAt", Sort.Direction.Descending), p);
        long total = query.count();
        List<SalesDoc> list = query.page(Page.of(page, size)).list();
        Map<UUID, String> codes = projectCodes(list.stream().map(x -> x.projectId).toList());
        LocalDate today = DocNumberService.today();
        List<SalesDocRow> rows = list.stream().map(x -> new SalesDocRow(x.id, x.docType, x.docNo, x.docDate, x.dueDate,
                x.status, x.customerName, codes.get(x.projectId), x.kind, x.totalAmount, x.netAmount, x.settledAmount,
                SalesDoc.INVOICES.contains(x.docType) ? x.outstanding() : null,
                SalesDoc.INVOICES.contains(x.docType) && Set.of("issued", "partial").contains(x.status)
                        && x.dueDate != null && x.dueDate.isBefore(today))).toList();
        return new PageResult<>(rows, total, page, size);
    }

    @Transactional
    public SalesDocDto get(UUID id) {
        return toDto(requireVisible(id));
    }

    // ================================================================= invoices

    @Transactional
    public SalesDocDto createInvoice(InvoiceRequest req) {
        requireWrite();
        SalesDoc d = new SalesDoc();
        d.docType = req.docType();
        d.docNo = draftNo();
        d.createdBy = currentUser.id();
        linkParties(d, req.customerId(), req.contractId(), req.projectId());
        applyInvoice(d, req);
        d.persist();
        List<SalesDocItem> items = writeItems(d, req.items());
        recalc(d, items);
        audit.log("sales_doc", d.id, AuditService.ACTION_CREATE, null, Map.of("type", d.docType, "total", d.totalAmount));
        return toDto(d, items);
    }

    @Transactional
    public SalesDocDto updateInvoice(UUID id, InvoiceRequest req) {
        SalesDoc d = requireWritable(id);
        if (!d.isDraft() || !SalesDoc.INVOICES.contains(d.docType)) {
            throw ApiException.conflict("not_editable", "แก้ไขได้เฉพาะใบแจ้งหนี้ฉบับร่าง");
        }
        d.docType = req.docType();
        applyInvoice(d, req);
        SalesDocItem.delete("docId", d.id);
        List<SalesDocItem> items = writeItems(d, req.items());
        recalc(d, items);
        audit.log("sales_doc", d.id, AuditService.ACTION_UPDATE, null, Map.of("total", d.totalAmount));
        return toDto(d, items);
    }

    /** ใบแจ้งหนี้จากงวดงานที่ส่งมอบแล้ว หรือใบเรียกเงินล่วงหน้าตามสัญญา */
    @Transactional
    public SalesDocDto fromContract(FromContractRequest req) {
        requireWrite();
        Contract c = contracts.requireVisible(req.contractId());
        if (!Contract.ACTIVE.equals(c.status) && !Contract.COMPLETED.equals(c.status)) {
            throw ApiException.conflict("contract_not_active", "ต้องเปิดใช้สัญญาก่อนจึงวางบิลได้");
        }
        SalesDoc d = new SalesDoc();
        d.docType = req.docType();
        d.docNo = draftNo();
        d.createdBy = currentUser.id();
        d.docDate = DocNumberService.today();
        d.dueDate = d.docDate.plusDays(settings.getInt("finance.default_due_days", 30));
        linkParties(d, null, c.id, null);
        d.vatPct = c.vatEnabled ? c.vatPct : BigDecimal.ZERO;
        d.whtPct = c.whtPct;
        List<ItemInput> inputs = new ArrayList<>();
        if (req.advance()) {
            if (c.advancePct.signum() <= 0) {
                throw ApiException.badRequest("no_advance", "สัญญานี้ไม่มีเงินล่วงหน้า");
            }
            Number existing = (Number) em.createNativeQuery("""
                            select count(*) from sales_docs where contract_id = ?1 and kind = 'advance'
                            and status <> 'void' and deleted_at is null""").setParameter(1, c.id).getSingleResult();
            if (existing.longValue() > 0) {
                throw ApiException.conflict("advance_exists", "เรียกเก็บเงินล่วงหน้าของสัญญานี้แล้ว");
            }
            d.kind = "advance";
            inputs.add(new ItemInput("เงินล่วงหน้า " + c.advancePct.stripTrailingZeros().toPlainString() + "% ตามสัญญาเลขที่ " + c.docNo,
                    BigDecimal.ONE, "งาน", Money.pct(c.amount, c.advancePct), null));
        } else {
            if (req.milestoneIds() == null || req.milestoneIds().isEmpty()) {
                throw ApiException.badRequest("no_milestones", "กรุณาเลือกงวดงานที่จะวางบิล");
            }
            d.kind = "milestone";
            d.retentionPct = c.retentionPct;
            BigDecimal base = BigDecimal.ZERO;
            for (UUID msId : req.milestoneIds()) {
                ContractMilestone m = ContractMilestone.findById(msId);
                if (m == null || !m.contractId.equals(c.id)) {
                    throw ApiException.badRequest("invalid_milestone", "งวดงานไม่ได้อยู่ในสัญญานี้");
                }
                if (!"ready".equals(m.status) && !"pending".equals(m.status)) {
                    throw ApiException.conflict("milestone_billed", "งวด \"" + m.name + "\" วางบิลแล้ว");
                }
                if (billedMilestone(m.id, null)) {
                    throw ApiException.conflict("milestone_billed", "งวด \"" + m.name + "\" มีใบแจ้งหนี้ฉบับร่างอยู่แล้ว");
                }
                String label = m.changeOrderId != null ? m.name
                        : "งวดที่ " + m.seq + " " + m.name + " (" + m.pct.stripTrailingZeros().toPlainString() + "%)";
                inputs.add(new ItemInput(label, BigDecimal.ONE, "งวด", m.amount, m.id));
                if (m.changeOrderId == null) {
                    base = base.add(m.amount);
                }
            }
            // หักคืนเงินล่วงหน้าตามสัดส่วนเฉพาะงวดตามสัญญา (งวด VO ไม่หัก)
            // งวดสุดท้าย (วางบิลงวดตามสัญญาที่เหลือครบ) หักส่วนที่เหลือทั้งหมดให้รวมได้เท่าเงินล่วงหน้าที่เรียกเก็บ
            Set<UUID> requested = new HashSet<>(req.milestoneIds());
            boolean lastBilling = ContractMilestone.listFor(c.id).stream()
                    .filter(m -> m.changeOrderId == null && !requested.contains(m.id))
                    .noneMatch(m -> ("ready".equals(m.status) || "pending".equals(m.status)) && !billedMilestone(m.id, null));
            Object[] adv = (Object[]) em.createNativeQuery("""
                            select coalesce(sum(taxable_amount) filter (where kind = 'advance'), 0),
                                   coalesce(sum(advance_deduct) filter (where kind <> 'advance'), 0)
                            from sales_docs where contract_id = ?1 and doc_type in ('invoice', 'invoice_tax')
                              and status <> 'void' and deleted_at is null""").setParameter(1, c.id).getSingleResult();
            d.advanceDeduct = base.signum() > 0 || lastBilling
                    ? FinanceCalculator.advanceDeduction(base, c.advancePct, SqlValues.decimal0(adv[0]), SqlValues.decimal0(adv[1]), lastBilling)
                    : BigDecimal.ZERO;
        }
        d.persist();
        List<SalesDocItem> items = writeItems(d, inputs);
        recalc(d, items);
        audit.log("sales_doc", d.id, AuditService.ACTION_CREATE, null,
                Map.of("type", d.docType, "contract", c.docNo, "kind", d.kind, "total", d.totalAmount));
        return toDto(d, items);
    }

    // ================================================================= issue / pay

    @Transactional
    public SalesDocDto issue(UUID id) {
        requireWrite();
        lock(id);
        SalesDoc d = requireVisible(id);
        if (!d.isDraft()) {
            throw ApiException.conflict("invalid_status", "เอกสารนี้ออกแล้ว");
        }
        List<SalesDocItem> items = SalesDocItem.listFor(d.id);
        if (SalesDoc.INVOICES.contains(d.docType)) {
            if (items.isEmpty() || d.totalAmount.signum() <= 0) {
                throw ApiException.badRequest("invalid_amount", "ยอดรวมต้องมากกว่า 0");
            }
            for (SalesDocItem it : items) {
                if (it.milestoneId != null) {
                    if (billedMilestone(it.milestoneId, d.id)) {
                        throw ApiException.conflict("milestone_billed", "งวดงาน \"" + it.description + "\" ถูกวางบิลในเอกสารอื่นแล้ว");
                    }
                    ContractMilestone m = ContractMilestone.findById(it.milestoneId);
                    if (m == null) {
                        throw ApiException.conflict("invalid_milestone", "ไม่พบงวดงาน \"" + it.description + "\" แล้ว");
                    }
                    if (!"ready".equals(m.status) && !"pending".equals(m.status)) {
                        throw ApiException.conflict("milestone_billed", "งวดงาน \"" + it.description + "\" วางบิลแล้ว");
                    }
                    // มูลค่างวดอาจถูกแก้หลังสร้างฉบับร่าง → ต้องตรงกับยอดในใบแจ้งหนี้
                    if (m.amount.compareTo(it.amount) != 0) {
                        throw ApiException.conflict("milestone_changed", "มูลค่างวด \"" + m.name + "\" ในสัญญาเปลี่ยนเป็น "
                                + m.amount.toPlainString() + " บาท แต่ในใบแจ้งหนี้เป็น " + it.amount.toPlainString()
                                + " บาท กรุณาแก้ไขหรือสร้างใบแจ้งหนี้ใหม่");
                    }
                    m.status = "billed";
                }
            }
        }
        SalesDoc creditRef = null;
        if (SalesDoc.CREDIT_NOTE.equals(d.docType)) {
            creditRef = d.refDocId == null ? null : lock(d.refDocId);
            if (creditRef == null || "void".equals(creditRef.status)) {
                throw ApiException.conflict("invalid_ref", "ใบกำกับภาษีที่อ้างอิงถูกยกเลิกแล้ว");
            }
            // ตรวจยอดลดหนี้สะสมซ้ำตอนออก (L12): ใบลดหนี้ที่ออกแล้วของเอกสารเดียวกัน + ใบนี้ ต้องไม่เกินมูลค่าเดิม
            BigDecimal issuedCredits = em.createQuery("""
                            select coalesce(sum(x.taxableAmount), 0) from SalesDoc x
                            where x.refDocId = ?1 and x.docType = 'credit_note' and x.status not in ('draft', 'void') and x.id <> ?2
                            """, BigDecimal.class).setParameter(1, creditRef.id).setParameter(2, d.id).getSingleResult();
            if (FinanceCalculator.creditExceeds(creditRef.taxableAmount, issuedCredits, d.taxableAmount)) {
                throw ApiException.conflict("credit_exceeds_original", "ยอดลดหนี้รวมเกินมูลค่าของเอกสารอ้างอิง (ลดหนี้ไปแล้ว "
                        + Money.round2(issuedCredits).toPlainString() + " บาท) กรุณายกเลิกฉบับร่างนี้แล้วสร้างใหม่");
            }
        }
        d.docNo = nextNo(d.docType, d.docDate);
        if (creditRef != null && SalesDoc.INVOICES.contains(creditRef.docType)
                && Set.of("issued", "partial", "paid").contains(creditRef.status)) {
            // ใบลดหนี้ลดยอดที่ลูกค้าต้องชำระของใบแจ้งหนี้/ใบกำกับภาษี (เก็บยอดที่ตัดไว้ใน settledAmount ของใบลดหนี้)
            BigDecimal applied = d.totalAmount.min(creditRef.outstanding()).max(BigDecimal.ZERO);
            d.settledAmount = Money.round2(applied);
            creditRef.settledAmount = Money.round2(creditRef.settledAmount.add(applied));
            refreshInvoiceStatus(creditRef);
        }
        d.status = "issued";
        d.issuedAt = Instant.now();
        audit.log("sales_doc", d.id, AuditService.ACTION_UPDATE, Map.of("status", "draft"),
                Map.of("status", d.status, "docNo", d.docNo));
        return toDto(d, items);
    }

    /**
     * รับชำระใบแจ้งหนี้และออกใบเสร็จอัตโนมัติ
     * ใบแจ้งหนี้ธรรมดาที่มี VAT → ใบเสร็จรับเงิน/ใบกำกับภาษี (VAT ตามสัดส่วนเงินที่รับ)
     * ใบแจ้งหนี้/ใบกำกับภาษี หรือไม่มี VAT → ใบเสร็จรับเงิน
     */
    @Transactional
    public SalesDocDto recordPayment(UUID invoiceId, PaymentRequest req) {
        requireWrite();
        lock(invoiceId); // กันรับชำระซ้อนพร้อมกันจนเกินยอดค้าง
        SalesDoc inv = requireVisible(invoiceId);
        if (!SalesDoc.INVOICES.contains(inv.docType) || !Set.of("issued", "partial").contains(inv.status)) {
            throw ApiException.conflict("invalid_status", "รับชำระได้เฉพาะใบแจ้งหนี้ที่ออกแล้วและยังค้างชำระ");
        }
        BigDecimal cash = Money.round2(req.cashAmount());
        BigDecimal wht = Money.round2(req.whtAmount());
        BigDecimal retention = Money.round2(req.retentionAmount());
        BigDecimal settled = cash.add(wht).add(retention);
        if (settled.signum() <= 0) {
            throw ApiException.badRequest("invalid_amount", "ยอดรับชำระต้องมากกว่า 0");
        }
        BigDecimal remaining = inv.outstanding();
        if (settled.compareTo(remaining) > 0) {
            throw ApiException.badRequest("over_payment", "ยอดรับชำระรวมเกินยอดค้าง " + remaining.toPlainString() + " บาท");
        }
        if (req.paidDate().isBefore(inv.docDate)) {
            throw ApiException.badRequest("invalid_date", "วันที่รับชำระต้องไม่ก่อนวันที่ใบแจ้งหนี้");
        }
        boolean isFinal = settled.compareTo(remaining) == 0;
        boolean taxReceipt = SalesDoc.INVOICE.equals(inv.docType) && inv.vatAmount.signum() > 0;

        SalesDoc r = new SalesDoc();
        r.docType = taxReceipt ? SalesDoc.TAX_RECEIPT : SalesDoc.RECEIPT;
        r.docDate = req.paidDate();
        r.docNo = nextNo(r.docType, r.docDate);
        r.status = "paid";
        r.customerId = inv.customerId;
        r.customerName = inv.customerName;
        r.customerAddress = inv.customerAddress;
        r.customerTaxId = inv.customerTaxId;
        r.customerBranchNo = inv.customerBranchNo;
        r.projectId = inv.projectId;
        r.contractId = inv.contractId;
        r.refDocId = inv.id;
        r.kind = inv.kind;
        r.vatPct = inv.vatPct;
        // VAT เกิดเมื่อได้รับเงิน (เงินรับ + ภาษีหัก ณ ที่จ่าย) ส่วนเงินประกันที่ลูกค้ากันไว้ยังไม่เกิดภาษี
        // → ออกใบกำกับส่วนนั้นตอนรับคืนเงินประกัน (ContractService.releaseRetention)
        BigDecimal received = cash.add(wht);
        BigDecimal priorVat = BigDecimal.ZERO;
        BigDecimal priorRetentionVat = BigDecimal.ZERO;
        for (SalesDoc x : SalesDoc.<SalesDoc>list("refDocId = ?1 and docType in ('receipt', 'tax_receipt', 'credit_note') and status not in ('void', 'draft')", inv.id)) {
            priorVat = priorVat.add(x.vatAmount);
            if (!SalesDoc.CREDIT_NOTE.equals(x.docType)) {
                priorRetentionVat = priorRetentionVat.add(FinanceCalculator.retentionVat(x.retentionAmount, inv.totalAmount, inv.vatAmount));
            }
        }
        BigDecimal vat = FinanceCalculator.vatPortion(received, retention, inv.totalAmount, inv.vatAmount, priorVat,
                priorRetentionVat, isFinal);
        r.vatAmount = vat;
        r.taxableAmount = received.subtract(vat);
        r.subtotal = r.taxableAmount;
        // ใบเสร็จแสดงเฉพาะยอดที่ได้รับ; settledAmount = ยอดที่ตัดใบแจ้งหนี้ (รวมเงินประกันที่ลูกค้ากัน)
        r.totalAmount = received;
        r.whtAmount = wht;
        r.whtPct = inv.whtPct;
        r.retentionAmount = retention;
        r.retentionPct = inv.retentionPct;
        r.netAmount = cash;
        r.settledAmount = settled;
        r.paymentMethod = req.method();
        r.paymentRef = UserNames.blankToNull(req.reference());
        r.paidDate = req.paidDate();
        r.notes = UserNames.blankToNull(req.notes());
        r.issuedAt = Instant.now();
        r.createdBy = currentUser.id();
        r.persist();
        SalesDocItem it = new SalesDocItem();
        it.docId = r.id;
        it.sortOrder = 1;
        it.description = "รับชำระตาม" + SalesDoc.TITLES.get(inv.docType) + " เลขที่ " + inv.docNo
                + (inv.projectId == null ? "" : " " + projectName(inv.projectId));
        it.quantity = BigDecimal.ONE;
        it.unitPrice = r.taxableAmount;
        it.amount = r.taxableAmount;
        it.persist();

        inv.settledAmount = Money.round2(inv.settledAmount.add(settled));
        inv.paidDate = req.paidDate();
        refreshInvoiceStatus(inv);
        audit.log("sales_doc", inv.id, AuditService.ACTION_UPDATE, null,
                Map.of("payment", settled, "receipt", r.docNo, "status", inv.status));
        return toDto(r);
    }

    // ================================================================= billing note / credit note

    @Transactional
    public SalesDocDto createBillingNote(BillingNoteRequest req) {
        requireWrite();
        Customer c = Customer.findById(req.customerId());
        if (c == null) {
            throw ApiException.badRequest("invalid_customer", "ไม่พบลูกค้า");
        }
        SalesDoc d = new SalesDoc();
        d.docType = SalesDoc.BILLING_NOTE;
        d.docNo = draftNo();
        d.docDate = req.docDate();
        d.dueDate = req.dueDate();
        d.notes = UserNames.blankToNull(req.notes());
        d.createdBy = currentUser.id();
        snapshot(d, c);
        d.persist();
        int order = 0;
        BigDecimal total = BigDecimal.ZERO;
        BigDecimal net = BigDecimal.ZERO;
        Set<UUID> projectIds = new HashSet<>();
        for (UUID invId : new java.util.LinkedHashSet<>(req.invoiceIds())) {
            SalesDoc inv = requireVisible(invId);
            if (!SalesDoc.INVOICES.contains(inv.docType) || !Set.of("issued", "partial").contains(inv.status)) {
                throw ApiException.badRequest("invalid_invoice", "ใบวางบิลรวมได้เฉพาะใบแจ้งหนี้ที่ออกแล้วและค้างชำระ (" + inv.docNo + ")");
            }
            if (!inv.customerId.equals(c.id)) {
                throw ApiException.badRequest("customer_mismatch", "ใบแจ้งหนี้ " + inv.docNo + " เป็นของลูกค้ารายอื่น");
            }
            em.createNativeQuery("insert into billing_note_lines (billing_note_id, invoice_id, sort_order) values (?1, ?2, ?3)")
                    .setParameter(1, d.id).setParameter(2, inv.id).setParameter(3, ++order).executeUpdate();
            total = total.add(inv.outstanding());
            net = net.add(inv.netAmount.subtract(inv.settledAmount.min(inv.netAmount)));
            if (inv.projectId != null) {
                projectIds.add(inv.projectId);
            }
        }
        if (projectIds.size() == 1) {
            d.projectId = projectIds.iterator().next();
        }
        d.totalAmount = Money.round2(total);
        d.subtotal = d.totalAmount;
        d.netAmount = Money.round2(net);
        audit.log("sales_doc", d.id, AuditService.ACTION_CREATE, null, Map.of("type", d.docType, "invoices", order));
        return toDto(d);
    }

    @Transactional
    public SalesDocDto createCreditNote(CreditNoteRequest req) {
        currentUser.requireAny("คุณไม่มีสิทธิ์ออกใบลดหนี้", Perm.FINANCE_VOID);
        // ล็อกเอกสารอ้างอิงก่อนคำนวณยอดลดหนี้สะสม: สร้างใบลดหนี้พร้อมกันจะคำนวณทีละใบ (L12)
        lock(req.refDocId());
        SalesDoc ref = requireVisible(req.refDocId());
        if (!SalesDoc.TAX_DOCS.contains(ref.docType) || ref.isDraft() || "void".equals(ref.status)) {
            throw ApiException.badRequest("invalid_ref", "ใบลดหนี้ต้องอ้างอิงใบกำกับภาษีที่ออกแล้ว");
        }
        BigDecimal credited = (BigDecimal) em.createQuery("""
                        select coalesce(sum(d.taxableAmount), 0) from SalesDoc d
                        where d.refDocId = ?1 and d.docType = 'credit_note' and d.status <> 'void'
                        """, BigDecimal.class).setParameter(1, ref.id).getSingleResult();
        BigDecimal original = Money.round2(ref.taxableAmount.subtract(credited));
        if (req.correctAmount().compareTo(original) >= 0) {
            throw ApiException.badRequest("invalid_amount", "มูลค่าที่ถูกต้องต้องน้อยกว่ามูลค่าเดิม " + original.toPlainString() + " บาท");
        }
        if (req.docDate().isBefore(ref.docDate)) {
            throw ApiException.badRequest("invalid_date", "วันที่ใบลดหนี้ต้องไม่ก่อนวันที่ใบกำกับภาษีเดิม");
        }
        FinanceCalculator.CreditResult cr = FinanceCalculator.credit(original, req.correctAmount(), ref.vatPct.signum() > 0, ref.vatPct);
        SalesDoc d = new SalesDoc();
        d.docType = SalesDoc.CREDIT_NOTE;
        d.docNo = draftNo();
        d.docDate = req.docDate();
        d.customerId = ref.customerId;
        d.customerName = ref.customerName;
        d.customerAddress = ref.customerAddress;
        d.customerTaxId = ref.customerTaxId;
        d.customerBranchNo = ref.customerBranchNo;
        d.projectId = ref.projectId;
        d.contractId = ref.contractId;
        d.refDocId = ref.id;
        d.vatPct = ref.vatPct;
        d.originalAmount = original;
        d.correctAmount = Money.round2(req.correctAmount());
        d.subtotal = cr.difference();
        d.taxableAmount = cr.difference();
        d.vatAmount = cr.vatAmount();
        d.totalAmount = cr.total();
        d.netAmount = cr.total();
        d.reason = req.reason().trim();
        d.notes = UserNames.blankToNull(req.notes());
        d.createdBy = currentUser.id();
        d.persist();
        SalesDocItem it = new SalesDocItem();
        it.docId = d.id;
        it.sortOrder = 1;
        it.description = "ลดหนี้ตาม" + SalesDoc.TITLES.get(ref.docType) + " เลขที่ " + ref.docNo;
        it.quantity = BigDecimal.ONE;
        it.unitPrice = cr.difference();
        it.amount = cr.difference();
        it.persist();
        audit.log("sales_doc", d.id, AuditService.ACTION_CREATE, null, Map.of("type", d.docType, "ref", ref.docNo, "total", d.totalAmount));
        return toDto(d);
    }

    // ================================================================= void / delete

    @Transactional
    public SalesDocDto voidDoc(UUID id, String reason) {
        currentUser.requireAny("คุณไม่มีสิทธิ์ยกเลิกเอกสาร", Perm.FINANCE_VOID);
        lock(id);
        SalesDoc d = requireVisible(id);
        if (d.isDraft()) {
            throw ApiException.conflict("is_draft", "ฉบับร่างให้ลบแทนการยกเลิก");
        }
        if ("void".equals(d.status)) {
            throw ApiException.conflict("already_void", "เอกสารนี้ถูกยกเลิกแล้ว");
        }
        if (SalesDoc.INVOICES.contains(d.docType)) {
            Number deps = (Number) em.createNativeQuery("""
                            select count(*) from sales_docs where ref_doc_id = ?1 and status <> 'void' and deleted_at is null
                            """).setParameter(1, d.id).getSingleResult();
            if (deps.longValue() > 0) {
                throw ApiException.conflict("has_receipts", "ใบแจ้งหนี้นี้มีใบเสร็จหรือใบลดหนี้แล้ว ให้ยกเลิกเอกสารเหล่านั้นก่อน");
            }
            for (SalesDocItem li : SalesDocItem.listFor(d.id)) {
                if (li.milestoneId != null) {
                    ContractMilestone m = ContractMilestone.findById(li.milestoneId);
                    if (m != null) {
                        m.status = "ready";
                    }
                }
            }
            detachFromBillingNotes(d);
        }
        if (Set.of(SalesDoc.RECEIPT, SalesDoc.TAX_RECEIPT).contains(d.docType)) {
            Number deps = (Number) em.createNativeQuery("""
                            select count(*) from sales_docs where ref_doc_id = ?1 and doc_type = 'credit_note' and status <> 'void' and deleted_at is null
                            """).setParameter(1, d.id).getSingleResult();
            if (deps.longValue() > 0) {
                throw ApiException.conflict("has_credit", "ใบเสร็จนี้มีใบลดหนี้อ้างอิงอยู่ ให้ยกเลิกใบลดหนี้ก่อน");
            }
        }
        if (Set.of(SalesDoc.RECEIPT, SalesDoc.TAX_RECEIPT).contains(d.docType) && d.refDocId != null) {
            if (d.contractId != null && d.retentionAmount.signum() > 0) {
                Contract c = Contract.findById(d.contractId);
                if (c != null && contracts.retentionWithheld(c.id).subtract(d.retentionAmount).compareTo(c.retentionReleased) < 0) {
                    throw ApiException.conflict("retention_released", "เงินประกันผลงานในใบเสร็จนี้รับคืนไปแล้ว ให้ยกเลิกใบเสร็จรับคืนเงินประกันก่อน");
                }
            }
            // คืนยอดค้างให้ใบแจ้งหนี้
            SalesDoc inv = lock(d.refDocId);
            if (inv != null && !"void".equals(inv.status)) {
                inv.settledAmount = Money.round2(inv.settledAmount.subtract(d.settledAmount)).max(BigDecimal.ZERO);
                refreshInvoiceStatus(inv);
            }
        }
        if (Set.of(SalesDoc.RECEIPT, SalesDoc.TAX_RECEIPT).contains(d.docType) && d.refDocId == null
                && SalesDoc.KIND_RETENTION.equals(d.kind) && d.contractId != null) {
            // ใบเสร็จรับคืนเงินประกันผลงาน → คืนยอดเงินประกันที่ยังไม่ได้รับ
            Contract c = Contract.findById(d.contractId);
            if (c != null) {
                c.retentionReleased = Money.round2(c.retentionReleased.subtract(d.settledAmount)).max(BigDecimal.ZERO);
            }
        }
        if (SalesDoc.CREDIT_NOTE.equals(d.docType) && d.refDocId != null && d.settledAmount.signum() > 0) {
            // คืนยอดที่ใบลดหนี้เคยตัดออกจากใบแจ้งหนี้
            SalesDoc inv = lock(d.refDocId);
            if (inv != null && SalesDoc.INVOICES.contains(inv.docType) && !"void".equals(inv.status)) {
                inv.settledAmount = Money.round2(inv.settledAmount.subtract(d.settledAmount)).max(BigDecimal.ZERO);
                refreshInvoiceStatus(inv);
            }
        }
        String from = d.status;
        d.status = "void";
        d.voidedAt = Instant.now();
        d.reason = (d.reason == null ? "" : d.reason + "\n") + "ยกเลิก: " + reason.trim();
        audit.log("sales_doc", d.id, AuditService.ACTION_DELETE, Map.of("status", from),
                Map.of("status", "void", "reason", reason.trim()));
        return toDto(d);
    }

    @Transactional
    public void delete(UUID id) {
        SalesDoc d = requireWritable(id);
        if (!d.isDraft()) {
            throw ApiException.conflict("not_editable", "ลบได้เฉพาะฉบับร่าง เอกสารที่ออกแล้วให้ยกเลิกแทน");
        }
        d.softDelete();
        audit.log("sales_doc", d.id, AuditService.ACTION_DELETE, Map.of("type", d.docType), null);
    }

    @Transactional
    public void logPrint(UUID id) {
        SalesDoc d = requireVisible(id);
        audit.log("sales_doc", d.id, AuditService.ACTION_EXPORT, null, Map.of("print", d.docNo));
    }

    // ================================================================= receivables

    @Transactional
    public Receivables receivables() {
        currentUser.requireAny("คุณไม่มีสิทธิ์ดูลูกหนี้", Perm.FINANCE_READ);
        LocalDate today = DocNumberService.today();
        StringBuilder w = new StringBuilder("docType in ('invoice', 'invoice_tax') and status in ('issued', 'partial')");
        Parameters p = new Parameters();
        if (!currentUser.can(Perm.PROJECT_READ_ALL)) {
            w.append(" and (projectId is null or projectId in :visibleProjects)");
            p.and("visibleProjects", projects.visibleProjectIds());
        }
        List<SalesDoc> open = SalesDoc.list(w.toString(), p);
        Map<UUID, BigDecimal[]> by = new LinkedHashMap<>();
        Map<UUID, String> names = new HashMap<>();
        for (SalesDoc d : open) {
            BigDecimal[] b = by.computeIfAbsent(d.customerId, k -> zeros(7));
            names.put(d.customerId, d.customerName);
            BigDecimal amt = d.outstanding();
            long late = d.dueDate == null ? 0 : ChronoUnit.DAYS.between(d.dueDate, today);
            int bucket = late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : late <= 90 ? 3 : 4;
            b[bucket] = b[bucket].add(amt);
            b[5] = b[5].add(amt);
        }
        // เงินประกันผลงานที่ลูกค้ากันไว้จริงในใบเสร็จ (ยังไม่คืน) ต่อสัญญา → รวมตามลูกค้า เฉพาะโครงการที่มองเห็น
        @SuppressWarnings("unchecked")
        List<Object[]> ret = em.createNativeQuery("""
                        select c.customer_id, c.customer_name, c.project_id,
                               coalesce((select sum(d.retention_amount) from sales_docs d where d.contract_id = c.id
                                         and d.doc_type in ('receipt', 'tax_receipt') and d.kind <> 'retention'
                                         and d.status <> 'void' and d.deleted_at is null), 0)
                               - c.retention_released
                        from contracts c where c.deleted_at is null
                        """).getResultList();
        Set<UUID> visible = currentUser.can(Perm.PROJECT_READ_ALL) ? null : new HashSet<>(projects.visibleProjectIds());
        for (Object[] r : ret) {
            BigDecimal held = SqlValues.decimal0(r[3]);
            if (held.signum() <= 0) {
                continue;
            }
            UUID pid = SqlValues.uuid(r[2]);
            if (visible != null && !visible.contains(pid)) {
                continue;
            }
            UUID cid = SqlValues.uuid(r[0]);
            names.putIfAbsent(cid, (String) r[1]);
            BigDecimal[] b = by.computeIfAbsent(cid, k -> zeros(7));
            b[6] = b[6].add(held);
        }
        List<AgingRow> rows = new ArrayList<>();
        BigDecimal[] t = zeros(7);
        by.forEach((cid, b) -> {
            rows.add(row(cid, names.get(cid), b));
            for (int i = 0; i < 7; i++) {
                t[i] = t[i].add(b[i]);
            }
        });
        rows.sort((a, b) -> b.total().compareTo(a.total()));
        return new Receivables(today, rows, row(null, "รวม", t));
    }

    private static AgingRow row(UUID id, String name, BigDecimal[] b) {
        return new AgingRow(id, name, Money.round2(b[0]), Money.round2(b[1]), Money.round2(b[2]), Money.round2(b[3]),
                Money.round2(b[4]), Money.round2(b[5]), Money.round2(b[6]));
    }

    private static BigDecimal[] zeros(int n) {
        BigDecimal[] a = new BigDecimal[n];
        java.util.Arrays.fill(a, BigDecimal.ZERO);
        return a;
    }

    // ================================================================= internals

    /** ล็อกแถวเอกสาร (SELECT ... FOR UPDATE) ก่อนอ่านยอด เพื่อกันการรับชำระ/ยกเลิก/ลดหนี้ซ้อนกัน */
    private static SalesDoc lock(UUID id) {
        return id == null ? null : SalesDoc.findById(id, LockModeType.PESSIMISTIC_WRITE);
    }

    /**
     * ออกเลขที่เอกสาร: เลขต้องเรียงตามวันที่ → ห้ามออกเอกสารย้อนวันก่อนเอกสารชุดเลขเดียวกันที่ออกไปแล้ว
     * (ล็อกตาม prefix ให้การตรวจวันที่กับการรันเลขเป็นลำดับเดียวกัน)
     */
    private String nextNo(String docType, LocalDate date) {
        String prefix = prefix(docType);
        em.createNativeQuery("select 1 from (select pg_advisory_xact_lock(hashtext(?1))) x")
                .setParameter(1, "sales_doc_no:" + prefix).getSingleResult();
        Set<String> types = new HashSet<>();
        for (String t : SalesDoc.DEFAULT_PREFIX.keySet()) {
            if (prefix.equals(prefix(t))) {
                types.add(t);
            }
        }
        types.add(docType);
        LocalDate last = em.createQuery("select max(d.docDate) from SalesDoc d where d.docType in :types and d.status <> 'draft'",
                LocalDate.class).setParameter("types", types).getSingleResult();
        if (last != null && date.isBefore(last)) {
            throw ApiException.badRequest("doc_date_order", "วันที่เอกสาร " + thaiDate(date) + " ก่อนวันที่ของ"
                    + SalesDoc.TITLES.get(docType) + "ฉบับล่าสุดที่ออกไปแล้ว (" + thaiDate(last)
                    + ") เลขที่เอกสารต้องเรียงตามวันที่ กรุณาใช้วันที่ตั้งแต่ " + thaiDate(last) + " เป็นต้นไป");
        }
        return docNumbers.next(prefix, date);
    }

    private static String thaiDate(LocalDate d) {
        return d.getDayOfMonth() + "/" + d.getMonthValue() + "/" + (d.getYear() + 543);
    }

    /** สถานะใบแจ้งหนี้ตามยอดค้าง (รวมเงินที่ตัดด้วยใบลดหนี้) และสถานะงวดงานในใบ */
    private static void refreshInvoiceStatus(SalesDoc inv) {
        boolean paid = inv.outstanding().signum() <= 0;
        inv.status = paid ? "paid" : inv.settledAmount.signum() == 0 ? "issued" : "partial";
        for (SalesDocItem li : SalesDocItem.listFor(inv.id)) {
            if (li.milestoneId != null) {
                ContractMilestone m = ContractMilestone.findById(li.milestoneId);
                if (m == null) {
                    continue;
                }
                if (paid && "billed".equals(m.status)) {
                    m.status = "paid";
                } else if (!paid && "paid".equals(m.status)) {
                    m.status = "billed";
                }
            }
        }
    }

    /** ใบแจ้งหนี้ถูกยกเลิก → ตัดยอดออกจากใบวางบิลที่รวมใบนี้ไว้ และบันทึกหมายเหตุให้เห็น */
    private void detachFromBillingNotes(SalesDoc inv) {
        @SuppressWarnings("unchecked")
        List<Object> ids = em.createNativeQuery("""
                        select l.billing_note_id from billing_note_lines l join sales_docs b on b.id = l.billing_note_id
                        where l.invoice_id = ?1 and b.deleted_at is null and b.status <> 'void'""").setParameter(1, inv.id).getResultList();
        BigDecimal net = inv.netAmount.subtract(inv.settledAmount.min(inv.netAmount));
        for (Object o : ids) {
            SalesDoc bn = lock(SqlValues.uuid(o));
            if (bn == null) {
                continue;
            }
            bn.totalAmount = Money.round2(bn.totalAmount.subtract(inv.outstanding())).max(BigDecimal.ZERO);
            bn.subtotal = bn.totalAmount;
            bn.netAmount = Money.round2(bn.netAmount.subtract(net)).max(BigDecimal.ZERO);
            bn.notes = Texts.appendLine(bn.notes, "ใบแจ้งหนี้ " + inv.docNo + " ถูกยกเลิก ปรับยอดวางบิลแล้ว");
            audit.log("sales_doc", bn.id, AuditService.ACTION_UPDATE, null, Map.of("voidedInvoice", inv.docNo, "total", bn.totalAmount));
        }
    }

    /**
     * ใบเสร็จรับคืนเงินประกันผลงาน (เรียกจาก ContractService.releaseRetention)
     * เงินประกันที่ลูกค้ากันไว้จากใบเสร็จรับเงิน/ใบกำกับภาษี ยังไม่ได้ออก VAT → ออกใบเสร็จรับเงิน/ใบกำกับภาษีพร้อม VAT ส่วนนั้น
     */
    @Transactional(Transactional.TxType.MANDATORY)
    public SalesDoc issueRetentionReceipt(Contract c, BigDecimal amount, LocalDate date) {
        Object[] pend = (Object[]) em.createNativeQuery("""
                        select
                          coalesce((select sum(r.retention_amount) from sales_docs r
                                    where r.contract_id = ?1 and r.doc_type = 'tax_receipt' and r.kind <> 'retention'
                                      and r.status <> 'void' and r.deleted_at is null), 0)
                          - coalesce((select sum(r.retention_amount) from sales_docs r
                                    where r.contract_id = ?1 and r.kind = 'retention' and r.status <> 'void' and r.deleted_at is null), 0),
                          coalesce((select sum(round(r.retention_amount * i.vat_amount / i.total_amount, 2)) from sales_docs r
                                    join sales_docs i on i.id = r.ref_doc_id
                                    where r.contract_id = ?1 and r.doc_type = 'tax_receipt' and r.kind <> 'retention'
                                      and r.status <> 'void' and r.deleted_at is null and i.total_amount > 0), 0)
                          - coalesce((select sum(r.vat_amount) from sales_docs r
                                    where r.contract_id = ?1 and r.kind = 'retention' and r.status <> 'void' and r.deleted_at is null), 0)
                        """).setParameter(1, c.id).getSingleResult();
        BigDecimal pendingBase = SqlValues.decimal0(pend[0]);
        BigDecimal pendingVat = SqlValues.decimal0(pend[1]);
        BigDecimal vat = FinanceCalculator.retentionReleaseVat(amount, pendingBase, pendingVat);
        SalesDoc r = new SalesDoc();
        r.docType = vat.signum() > 0 ? SalesDoc.TAX_RECEIPT : SalesDoc.RECEIPT;
        r.docDate = date;
        r.docNo = nextNo(r.docType, date);
        r.status = "paid";
        r.customerId = c.customerId;
        r.customerName = c.customerName;
        r.customerAddress = c.customerAddress;
        r.customerTaxId = c.customerTaxId;
        r.customerBranchNo = c.customerBranchNo;
        r.projectId = c.projectId;
        r.contractId = c.id;
        r.kind = SalesDoc.KIND_RETENTION;
        r.vatPct = vat.signum() > 0 ? c.vatPct : BigDecimal.ZERO;
        r.vatAmount = vat;
        r.taxableAmount = Money.round2(amount.subtract(vat));
        r.subtotal = r.taxableAmount;
        r.totalAmount = Money.round2(amount);
        r.netAmount = r.totalAmount;
        r.settledAmount = r.totalAmount;
        // ส่วนของเงินประกันที่เลื่อน VAT ไว้ซึ่งใบนี้ออกภาษีให้แล้ว
        r.retentionAmount = Money.round2(amount.min(pendingBase.max(BigDecimal.ZERO)));
        r.paidDate = date;
        r.issuedAt = Instant.now();
        r.createdBy = currentUser.id();
        r.persist();
        SalesDocItem it = new SalesDocItem();
        it.docId = r.id;
        it.sortOrder = 1;
        it.description = "รับคืนเงินประกันผลงานตามสัญญาเลขที่ " + c.docNo + (c.projectId == null ? "" : " " + projectName(c.projectId));
        it.quantity = BigDecimal.ONE;
        it.unitPrice = r.taxableAmount;
        it.amount = r.taxableAmount;
        it.persist();
        audit.log("sales_doc", r.id, AuditService.ACTION_CREATE, null,
                Map.of("type", r.docType, "kind", r.kind, "contract", c.docNo, "total", r.totalAmount));
        return r;
    }

    private void linkParties(SalesDoc d, UUID customerId, UUID contractId, UUID projectId) {
        if (contractId != null) {
            Contract c = contracts.requireVisible(contractId);
            d.contractId = c.id;
            d.projectId = c.projectId;
            d.customerId = c.customerId;
            d.customerName = c.customerName;
            d.customerAddress = c.customerAddress;
            d.customerTaxId = c.customerTaxId;
            d.customerBranchNo = c.customerBranchNo;
            return;
        }
        if (projectId != null) {
            Project p = projects.requireVisible(projectId);
            d.projectId = p.id;
            customerId = customerId == null ? p.customerId : customerId;
        }
        Customer c = customerId == null ? null : Customer.findById(customerId);
        if (c == null) {
            throw ApiException.badRequest("invalid_customer", "กรุณาเลือกลูกค้า");
        }
        snapshot(d, c);
    }

    private static void snapshot(SalesDoc d, Customer c) {
        d.customerId = c.id;
        d.customerName = c.name;
        d.customerAddress = c.billingAddress;
        d.customerTaxId = c.taxId;
        d.customerBranchNo = c.branchNo;
    }

    private void applyInvoice(SalesDoc d, InvoiceRequest req) {
        if (!WHT.contains(req.whtPct().intValue()) || req.whtPct().compareTo(BigDecimal.valueOf(req.whtPct().intValue())) != 0) {
            throw ApiException.badRequest("invalid_wht", "หัก ณ ที่จ่ายต้องเป็น 0, 1, 2, 3 หรือ 5%");
        }
        if (req.dueDate() != null && req.dueDate().isBefore(req.docDate())) {
            throw ApiException.badRequest("invalid_due", "วันครบกำหนดต้องไม่ก่อนวันที่เอกสาร");
        }
        d.docDate = req.docDate();
        d.dueDate = req.dueDate();
        d.kind = d.contractId == null ? "normal" : req.kind() == null ? d.kind : req.kind();
        if (UserNames.blankToNull(req.customerName()) != null) {
            d.customerName = req.customerName().trim();
            d.customerAddress = UserNames.blankToNull(req.customerAddress());
            d.customerTaxId = UserNames.blankToNull(req.customerTaxId());
            d.customerBranchNo = UserNames.blankToNull(req.customerBranchNo());
        }
        d.discountAmount = Money.round2(req.discountAmount());
        d.advanceDeduct = Money.round2(req.advanceDeduct());
        d.vatPct = req.vatEnabled() ? req.vatPct() : BigDecimal.ZERO;
        d.retentionPct = req.retentionPct();
        d.whtPct = req.whtPct();
        d.notes = UserNames.blankToNull(req.notes());
    }

    private List<SalesDocItem> writeItems(SalesDoc d, List<ItemInput> inputs) {
        List<SalesDocItem> out = new ArrayList<>();
        int order = 0;
        for (ItemInput in : inputs) {
            SalesDocItem it = new SalesDocItem();
            it.docId = d.id;
            it.sortOrder = ++order;
            it.description = in.description().trim();
            it.quantity = in.quantity();
            it.unit = UserNames.blankToNull(in.unit());
            it.unitPrice = Money.round2(in.unitPrice());
            if (in.milestoneId() != null) {
                ContractMilestone m = ContractMilestone.findById(in.milestoneId());
                if (m == null || d.contractId == null || !m.contractId.equals(d.contractId)) {
                    throw ApiException.badRequest("invalid_milestone", "งวดงานไม่ได้อยู่ในสัญญาของเอกสารนี้");
                }
                it.milestoneId = m.id;
            }
            it.persist();
            out.add(it);
        }
        return out;
    }

    private static void recalc(SalesDoc d, List<SalesDocItem> items) {
        FinanceCalculator.Result r = FinanceCalculator.compute(new FinanceCalculator.Input(
                items.stream().map(i -> new FinanceCalculator.Line(i.quantity, i.unitPrice)).toList(),
                d.discountAmount, d.advanceDeduct, d.vatPct.signum() > 0, d.vatPct, d.retentionPct, d.whtPct));
        for (int i = 0; i < items.size(); i++) {
            items.get(i).amount = r.lineAmounts().get(i);
        }
        if (r.taxable().signum() < 0) {
            throw ApiException.badRequest("invalid_amount", "ส่วนลดและเงินล่วงหน้าที่หักรวมกันเกินยอดรวม");
        }
        d.subtotal = r.subtotal();
        d.taxableAmount = r.taxable();
        d.vatAmount = r.vatAmount();
        d.totalAmount = r.total();
        d.retentionAmount = r.retentionAmount();
        d.whtAmount = r.whtAmount();
        d.netAmount = r.net();
    }

    /** งวดนี้อยู่ในใบแจ้งหนี้อื่นที่ยังไม่ถูกยกเลิกหรือไม่ */
    private boolean billedMilestone(UUID milestoneId, UUID exceptDocId) {
        Number n = (Number) em.createNativeQuery("""
                        select count(*) from sales_doc_items i join sales_docs d on d.id = i.doc_id
                        where i.milestone_id = ?1 and d.status <> 'void' and d.deleted_at is null
                          and d.doc_type in ('invoice', 'invoice_tax') and (cast(?2 as uuid) is null or d.id <> ?2)
                        """).setParameter(1, milestoneId).setParameter(2, exceptDocId).getSingleResult();
        return n.longValue() > 0;
    }

    private String prefix(String docType) {
        return projects.prefix(docType, SalesDoc.DEFAULT_PREFIX.get(docType));
    }

    private static String draftNo() {
        return "ร่าง-" + UUID.randomUUID().toString().substring(0, 8);
    }

    private String projectName(UUID projectId) {
        Project p = Project.findById(projectId);
        return p == null ? "" : "(" + p.name + ")";
    }

    private Map<UUID, String> projectCodes(List<UUID> ids) {
        return IdNames.load("select id, code from projects where id in (:ids)", ids);
    }

    private static DocLink link(SalesDoc d) {
        return new DocLink(d.id, d.docType, d.docNo, d.docDate, d.status, d.totalAmount, d.netAmount,
                SalesDoc.INVOICES.contains(d.docType) ? d.outstanding() : null);
    }

    SalesDocDto toDto(SalesDoc d) {
        return toDto(d, SalesDocItem.listFor(d.id));
    }

    SalesDocDto toDto(SalesDoc d, List<SalesDocItem> items) {
        Project p = d.projectId == null ? null : Project.findById(d.projectId);
        Contract c = d.contractId == null ? null : Contract.findById(d.contractId);
        SalesDoc ref = d.refDocId == null ? null : SalesDoc.findById(d.refDocId);
        List<DocLink> related = SalesDoc.<SalesDoc>list("refDocId = ?1 order by docDate, createdAt", d.id).stream()
                .map(SalesDocService::link).toList();
        List<DocLink> lines = new ArrayList<>();
        if (SalesDoc.BILLING_NOTE.equals(d.docType)) {
            @SuppressWarnings("unchecked")
            List<Object> ids = em.createNativeQuery("select invoice_id from billing_note_lines where billing_note_id = ?1 order by sort_order")
                    .setParameter(1, d.id).getResultList();
            for (Object o : ids) {
                SalesDoc inv = SalesDoc.findById(SqlValues.uuid(o));
                if (inv != null) {
                    lines.add(link(inv));
                }
            }
        } else if (SalesDoc.INVOICES.contains(d.docType)) {
            @SuppressWarnings("unchecked")
            List<Object> ids = em.createNativeQuery("""
                            select l.billing_note_id from billing_note_lines l join sales_docs b on b.id = l.billing_note_id
                            where l.invoice_id = ?1 and b.deleted_at is null""").setParameter(1, d.id).getResultList();
            for (Object o : ids) {
                SalesDoc bn = SalesDoc.findById(SqlValues.uuid(o));
                if (bn != null) {
                    lines.add(link(bn));
                }
            }
        }
        boolean write = currentUser.can(Perm.FINANCE_WRITE);
        boolean isInvoice = SalesDoc.INVOICES.contains(d.docType);
        List<ItemDto> its = items.stream().map(i -> new ItemDto(i.id, i.sortOrder, i.description, i.quantity, i.unit,
                i.unitPrice, i.amount, i.milestoneId)).toList();
        return new SalesDocDto(d.id, d.docType, SalesDoc.TITLES.get(d.docType), d.docNo, d.docDate, d.dueDate, d.status,
                d.customerId, d.customerName, d.customerAddress, d.customerTaxId, d.customerBranchNo, d.projectId,
                p == null ? null : p.code, p == null ? null : p.name, d.contractId, c == null ? null : c.docNo, d.kind,
                d.subtotal, d.discountAmount, d.advanceDeduct, d.taxableAmount, d.vatPct.signum() > 0, d.vatPct,
                d.vatAmount, d.totalAmount, d.retentionPct, d.retentionAmount, d.whtPct, d.whtAmount, d.netAmount,
                d.settledAmount, isInvoice ? d.outstanding() : null, d.originalAmount, d.correctAmount, d.reason,
                d.paymentMethod, d.paymentRef, d.paidDate, d.notes, d.issuedAt, d.voidedAt, UserNames.one(d.createdBy),
                its, ref == null ? null : link(ref), related, lines,
                write && d.isDraft() && isInvoice,
                write && d.isDraft(),
                write && isInvoice && Set.of("issued", "partial").contains(d.status),
                currentUser.can(Perm.FINANCE_VOID) && !d.isDraft() && !"void".equals(d.status),
                currentUser.can(Perm.FINANCE_VOID) && SalesDoc.TAX_DOCS.contains(d.docType) && !d.isDraft() && !"void".equals(d.status));
    }
}
