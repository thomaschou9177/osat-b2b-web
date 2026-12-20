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
    int RequestedQty,
    int CompletedQty,
    string Status,
    DateOnly? DueDate,
    string? Remark,
    DateTimeOffset CreatedAt
);

public record CreateWorkOrderRequest(
    string WorkOrderNo,
    long CustomerId,
    string? LotNo,
    string? ServiceType,
    int RequestedQty,
    DateOnly? DueDate,
    string? Remark,
    string? ChangedBy
);