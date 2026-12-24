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
    /// <param name="customerId">Owners id, taken from the validated JWT claims.</param>
    /// <param name="shippingAddressId">
    /// Optional saved address id. When null the default (or only) address is used.
    /// </param>
    /// <param name="cancellationToken">Request cancellation token.</param>
    Task<OrderResponse> CreateOrderAsync(int customerId, int? shippingAddressId, CancellationToken cancellationToken = default);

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
    /// Cancels an order belonging to the authenticated customer.
    /// Only allowed for Pending or Confirmed orders. Restores stock.
    /// </summary>
    /// <param name="customerId">Owner's id, taken from the validated JWT claims.</param>
    /// <param name="orderId">The order to cancel.</param>
    /// <param name="cancellationToken">Request cancellation token.</param>
    Task<OrderResponse?> CancelOrderAsync(int customerId, int orderId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets all orders (paginated, optionally filtered by status and order
    /// number search). Staff or Admin.
    /// </summary>
    Task<PagedResponse<OrderResponse>> GetAllOrdersAsync(int page = 1, int pageSize = 20, string? status = null, string? search = null, CancellationToken cancellationToken = default);

    /// <summary>
    /// Gets a specific order by ID. Staff or Admin.
    /// </summary>
    Task<OrderResponse?> GetOrderByIdAdminAsync(int orderId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Updates an order's status. Staff or Admin.
    /// Validates transitions and restores stock on eligible cancellations.
    /// </summary>
    Task<OrderResponse?> UpdateOrderStatusAsync(int orderId, string newStatus, CancellationToken cancellationToken = default);
}