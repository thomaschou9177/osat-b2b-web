namespace OsatB2bweb.Api.Models;

public record CustomerDto(
    long Id,
    string CustomerCode,
    string CustomerName,
    string? ReportFormat,
    bool IsActive
);

public record WorkOrderDto(
    long Id,
    string WorkOrderNo,
    long CustomerId,
    string CustomerCode,
    string CustomerName,
    string? LotNo,
    string? ServiceType,
    long RequestedQty,
    long CompletedQty,
    string Status,
    DateOnly? DueDate,
    string? Remark,
    DateTimeOffset CreatedAt
);

public record WorkOrderStatusLogDto(
    long Id,
    long WorkOrderId,
    string? FromStatus,
    string ToStatus,
    string? ChangedBy,
    string? Reason,
    DateTimeOffset ChangedAt
);

public record ImportBatchDto(
    long Id,
    string BatchCode,
    string? SourceFilename,
    int TotalRows,
    int SuccessRows,
    int FailedRows,
    string Status,
    DateTimeOffset StartedAt,
    DateTimeOffset? FinishedAt
);

public record ImportErrorDto(
    long Id,
    long BatchId,
    int RowNumber,
    string? WorkOrderNo,
    string ErrorCode,
    string ErrorMessage,
    string? RawPayload,
    DateTimeOffset CreatedAt
);

public record WorkOrderSummaryRowDto(
    long CustomerId,
    string CustomerCode,
    string CustomerName,
    string Status,
    int WorkOrderCount,
    long TotalRequestedQty,
    long TotalCompletedQty,
    double CompletionRate
);

public record WorkOrderSummaryReportDto(
    int TotalWorkOrders,
    long TotalRequestedQty,
    long TotalCompletedQty,
    double OverallCompletionRate,
    IReadOnlyList<WorkOrderSummaryRowDto> Items
);

public record CreateWorkOrderRequest(
    string WorkOrderNo,
    long CustomerId,
    string? LotNo,
    string? ServiceType,
    long RequestedQty,
    DateOnly? DueDate,
    string? Remark,
    string? ChangedBy
);

public record UpdateWorkOrderStatusRequest(
    string ToStatus,
    long? CompletedQty,
    string? Reason,
    string? ChangedBy
);

public record CreateImportBatchRequest(
    string? BatchCode,
    string? SourceFilename,
    string? ChangedBy,
    IReadOnlyList<ImportWorkOrderRowItem> Rows
);

public record ImportWorkOrderRowItem(
    string? WorkOrderNo,
    long? CustomerId,
    string? CustomerCode,
    string? LotNo,
    string? ServiceType,
    long? RequestedQty,
    string? DueDate,
    string? Remark
);
