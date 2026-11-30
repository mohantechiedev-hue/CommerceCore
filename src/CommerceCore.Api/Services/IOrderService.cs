using CommerceCore.Api.Dtos.Orders;
using CommerceCore.Api.Services;

namespace CommerceCore.Api.Services;

/// <summary>
/// Business operations for orders. Controllers depend on this
/// abstraction, which makes the logic easy to test and swap later.
/// </summary>
public interface IOrderService
{
    /// <summary>
    /// Creates an order from the authenticated customer's cart.
    /// Performs transactional checkout with stock deduction.
    /// </summary>
    Task<OrderResponse> CreateOrderAsync(int customerId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets the authenticated customer's orders (paginated).
    /// </summary>
    Task<PagedResponse<OrderResponse>> GetMyOrdersAsync(int customerId, int page = 1, int pageSize = 20, CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets a specific order belonging to the authenticated customer.
    /// Returns null if not found or not owned by the customer.
    /// </summary>
    Task<OrderResponse?> GetMyOrderByIdAsync(int customerId, int orderId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets all orders (paginated, optionally filtered by status). Admin only.
    /// </summary>
    Task<PagedResponse<OrderResponse>> GetAllOrdersAsync(int page = 1, int pageSize = 20, string? status = null, CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets a specific order by ID. Admin only.
    /// </summary>
    Task<OrderResponse?> GetOrderByIdAdminAsync(int orderId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Updates an order's status. Admin only.
    /// Validates transitions and restores stock on eligible cancellations.
    /// </summary>
    Task<OrderResponse?> UpdateOrderStatusAsync(int orderId, string newStatus, CancellationToken cancellationToken = default);
}