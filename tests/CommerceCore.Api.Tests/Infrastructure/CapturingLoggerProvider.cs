using System.Collections.Concurrent;
using Microsoft.Extensions.Logging;

namespace CommerceCore.Api.Tests.Infrastructure;

/// <summary>
/// Minimal in-memory logger provider used to assert that request logs contain
/// the expected fields. It also captures logging scopes, which is how the
/// correlation ID reaches structured logging sinks.
/// </summary>
public sealed class CapturingLoggerProvider : ILoggerProvider, ISupportExternalScope
{
    private readonly ConcurrentQueue<CapturedLogEntry> _entries = new();
    private IExternalScopeProvider? _scopeProvider;

    public IReadOnlyCollection<CapturedLogEntry> Entries => _entries;

    public void SetScopeProvider(IExternalScopeProvider scopeProvider)
    {
        _scopeProvider = scopeProvider;
    }

    public ILogger CreateLogger(string categoryName) => new CapturingLogger(this, categoryName);

    public void Dispose()
    {
    }

    public sealed record CapturedLogEntry(
        string Category,
        LogLevel Level,
        string Message,
        Exception? Exception,
        IReadOnlyList<object> Scopes);

    private sealed class CapturingLogger : ILogger
    {
        private readonly CapturingLoggerProvider _provider;
        private readonly string _category;

        public CapturingLogger(CapturingLoggerProvider provider, string category)
        {
            _provider = provider;
            _category = category;
        }

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull
        {
            return _provider._scopeProvider?.Push(state);
        }

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel,
            EventId eventId,
            TState state,
            Exception? exception,
            Func<TState, Exception?, string> formatter)
        {
            var scopes = new List<object>();
            _provider._scopeProvider?.ForEachScope(
                static (scope, list) =>
                {
                    if (scope is not null)
                    {
                        list.Add(scope);
                    }
                },
                scopes);

            _provider._entries.Enqueue(new CapturedLogEntry(
                _category,
                logLevel,
                formatter(state, exception),
                exception,
                scopes));
        }
    }
}
