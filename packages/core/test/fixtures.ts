// Test inputs. Built from string arrays so tabs and escapes are exact.
// The browser preview (dist/preview/index.html) has a button for each of them.

const lines = (...l: string[]) => l.join('\n');

/** Spring Boot 3 trace with three causes, CGLIB proxy, "... n more" and a JSON body in the root cause. */
export const springBoot = lines(
  'jakarta.servlet.ServletException: Request processing failed: com.acme.orders.OrderProcessingException: Failed to submit order 4711',
  '\tat org.springframework.web.servlet.FrameworkServlet.processRequest(FrameworkServlet.java:1022)',
  '\tat org.springframework.web.servlet.FrameworkServlet.doPost(FrameworkServlet.java:925)',
  '\tat jakarta.servlet.http.HttpServlet.service(HttpServlet.java:590)',
  '\tat org.springframework.web.servlet.FrameworkServlet.service(FrameworkServlet.java:885)',
  '\tat jakarta.servlet.http.HttpServlet.service(HttpServlet.java:658)',
  '\tat org.apache.catalina.core.ApplicationFilterChain.internalDoFilter(ApplicationFilterChain.java:205)',
  '\tat org.apache.catalina.core.ApplicationFilterChain.doFilter(ApplicationFilterChain.java:149)',
  '\tat org.springframework.web.filter.RequestContextFilter.doFilterInternal(RequestContextFilter.java:100)',
  '\tat org.springframework.web.filter.OncePerRequestFilter.doFilter(OncePerRequestFilter.java:116)',
  '\tat org.apache.catalina.core.StandardWrapperValve.invoke(StandardWrapperValve.java:167)',
  '\tat org.apache.catalina.connector.CoyoteAdapter.service(CoyoteAdapter.java:340)',
  '\tat org.apache.coyote.http11.Http11Processor.service(Http11Processor.java:391)',
  '\tat org.apache.tomcat.util.net.NioEndpoint$SocketProcessor.doRun(NioEndpoint.java:1744)',
  '\tat java.base/java.lang.Thread.run(Thread.java:1583)',
  'Caused by: com.acme.orders.OrderProcessingException: Failed to submit order 4711',
  '\tat com.acme.orders.service.OrderService.submit(OrderService.java:88)',
  '\tat java.base/jdk.internal.reflect.DirectMethodHandleAccessor.invoke(DirectMethodHandleAccessor.java:103)',
  '\tat java.base/java.lang.reflect.Method.invoke(Method.java:580)',
  '\tat org.springframework.aop.support.AopUtils.invokeJoinpointUsingReflection(AopUtils.java:351)',
  '\tat org.springframework.aop.framework.ReflectiveMethodInvocation.proceed(ReflectiveMethodInvocation.java:163)',
  '\tat org.springframework.transaction.interceptor.TransactionInterceptor.invoke(TransactionInterceptor.java:119)',
  '\tat org.springframework.aop.framework.ReflectiveMethodInvocation.proceed(ReflectiveMethodInvocation.java:184)',
  '\tat org.springframework.aop.framework.CglibAopProxy$DynamicAdvisedInterceptor.intercept(CglibAopProxy.java:765)',
  '\tat com.acme.orders.service.OrderService$$SpringCGLIB$$0.submit(<generated>)',
  '\tat com.acme.orders.web.OrderController.create(OrderController.java:42)',
  '\tat java.base/jdk.internal.reflect.DirectMethodHandleAccessor.invoke(DirectMethodHandleAccessor.java:103)',
  '\tat java.base/java.lang.reflect.Method.invoke(Method.java:580)',
  '\tat org.springframework.web.method.support.InvocableHandlerMethod.doInvoke(InvocableHandlerMethod.java:255)',
  '\tat org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerAdapter.invokeHandlerMethod(RequestMappingHandlerAdapter.java:926)',
  '\tat org.springframework.web.servlet.DispatcherServlet.doDispatch(DispatcherServlet.java:1089)',
  '\tat org.springframework.web.servlet.DispatcherServlet.doService(DispatcherServlet.java:979)',
  '\t... 14 more',
  'Caused by: org.springframework.web.client.HttpClientErrorException$UnprocessableEntity: 422 Unprocessable Entity: "{"error":"VALIDATION_FAILED","traceId":"7f3a9c21e4b0","details":[{"field":"customer.vatId","message":"must match ^DE[0-9]{9}$","rejected":"DE12345"}]}"',
  '\tat org.springframework.web.client.HttpClientErrorException.create(HttpClientErrorException.java:186)',
  '\tat org.springframework.web.client.DefaultResponseErrorHandler.handleError(DefaultResponseErrorHandler.java:200)',
  '\tat org.springframework.web.client.DefaultResponseErrorHandler.handleError(DefaultResponseErrorHandler.java:145)',
  '\tat org.springframework.web.client.RestTemplate.handleResponse(RestTemplate.java:932)',
  '\tat org.springframework.web.client.RestTemplate.doExecute(RestTemplate.java:881)',
  '\tat org.springframework.web.client.RestTemplate.postForObject(RestTemplate.java:481)',
  '\tat com.acme.orders.client.BillingClient.createInvoice(BillingClient.java:57)',
  '\tat com.acme.orders.service.OrderService.submit(OrderService.java:81)',
  '\t... 22 more',
);

/** The same trace pasted as one line with literal \n and \t, e.g. copied out of a JSON string. */
export const springBootEscaped = JSON.stringify(springBoot).slice(1, -1);

/** The same trace with Windows line endings and ANSI colours. */
export const springBootCrlfAnsi = springBoot
  .replace(/^(Caused by:)/gm, '\x1b[31m$1\x1b[0m')
  .replace(/\n/g, '\r\n');

/** One Logstash-encoder JSON event. */
export const logstashEvent = JSON.stringify({
  '@timestamp': '2026-12-16T09:41:07.312+01:00',
  level: 'ERROR',
  logger_name: 'o.a.c.c.C.[.[.[/].[dispatcherServlet]',
  thread_name: 'http-nio-8080-exec-7',
  message: 'Servlet.service() for servlet [dispatcherServlet] threw exception',
  stack_trace: springBoot,
});

const restTrace = lines(
  'org.springframework.web.client.HttpClientErrorException$UnprocessableEntity: 422 Unprocessable Entity',
  '\tat org.springframework.web.client.HttpClientErrorException.create(HttpClientErrorException.java:186)',
  '\tat org.springframework.web.client.RestTemplate.handleResponse(RestTemplate.java:932)',
);
const line1Full = JSON.stringify({ level: 'ERROR', pod: 'orders-7f9c', stack_trace: restTrace });

/**
 * Grafana Explore copy: newest first, a timestamp and tab before each line, and
 * every kind of damage: cut off, missing brace, starting mid-object, double-escaped.
 */
export const grafanaJsonLines = lines(
  // L1: cut off inside the second frame
  '2026-12-16 09:41:07.312\t' + line1Full.slice(0, line1Full.indexOf('handleResponse') + 8),
  // L2: no trace
  '2026-12-16 09:41:07.298\t' + JSON.stringify({ level: 'WARN', pod: 'orders-7f9c', message: 'Retry 2/2 for POST /invoices' }),
  // L3: closing brace missing
  '2026-12-16 09:40:52.101\t' + JSON.stringify({
    level: 'ERROR', pod: 'orders-2b1d', message: 'Mapping failed',
    stack_trace: lines(
      'java.lang.NullPointerException: Cannot invoke "com.acme.orders.Customer.getVatId()" because "order.customer" is null',
      '\tat com.acme.orders.billing.InvoiceMapper.toDto(InvoiceMapper.java:31)',
      '\tat com.acme.orders.billing.InvoiceService.create(InvoiceService.java:44)',
    ),
  }).slice(0, -1),
  // L4: selection started inside the object
  '2026-12-16 09:40:31.877\t' + JSON.stringify({
    level: 'ERROR', pod: 'orders-2b1d', logger: 'o.h.engine.jdbc.spi.SqlExceptionHelper',
    stack_trace: lines(
      'org.springframework.orm.ObjectOptimisticLockingFailureException: Row was updated or deleted by another transaction',
      '\tat org.springframework.orm.jpa.vendor.HibernateJpaDialect.convertHibernateAccessException(HibernateJpaDialect.java:325)',
    ),
  }).slice(2),
  // L5: escaped twice
  '2026-12-16 09:39:10.004\t' + JSON.stringify(JSON.stringify({
    level: 'ERROR',
    stack_trace: lines(
      'java.net.SocketTimeoutException: Read timed out',
      '\tat java.base/sun.nio.ch.NioSocketImpl.timedRead(NioSocketImpl.java:278)',
      '\tat com.acme.orders.client.BillingClient.createInvoice(BillingClient.java:57)',
    ),
  })).slice(1, -1),
);

/** Grafana copy of an app that logs plain text: one Loki line per trace line, newest first. */
export const grafanaPlainLines = lines(
  '2026-12-16 09:42:00.004\t\t... 12 more',
  '2026-12-16 09:42:00.004\t\tat com.acme.orders.stock.StockLedger.book(StockLedger.java:58)',
  '2026-12-16 09:42:00.004\t\tat com.acme.orders.stock.StockService.reserve(StockService.java:112)',
  '2026-12-16 09:42:00.004\tCaused by: org.hibernate.StaleObjectStateException: Row was updated or deleted by another transaction',
  '2026-12-16 09:42:00.003\t\tat com.acme.orders.web.StockController.reserve(StockController.java:40)',
  '2026-12-16 09:42:00.003\t\tat org.springframework.orm.jpa.EntityManagerFactoryUtils.convertJpaAccessExceptionIfPossible(EntityManagerFactoryUtils.java:438)',
  '2026-12-16 09:42:00.003\torg.springframework.orm.ObjectOptimisticLockingFailureException: Row was updated or deleted by another transaction',
  '2026-12-16 09:41:59.990\tINFO  Reserving stock for order 4712',
);

/** `kubectl logs --timestamps` of Spring Boot console output: prefix on every line, ANSI, one frame hard-wrapped. */
export const kubectlPrefixed = lines(
  '2026-12-16T08:41:07.312345678Z \x1b[2m2026-12-16T09:41:07.312+01:00\x1b[0m \x1b[31mERROR\x1b[0m 18244 --- [order-service] [nio-8080-exec-7] o.a.c.c.C.[.[.[/].[dispatcherServlet]    : Servlet.service() for servlet [dispatcherServlet] threw exception',
  '2026-12-16T08:41:07.312345678Z ',
  '2026-12-16T08:41:07.312345678Z java.lang.IllegalStateException: Invoice template missing',
  '2026-12-16T08:41:07.312345678Z \tat com.acme.orders.billing.InvoiceRenderer.render(InvoiceRenderer.java:88)',
  '2026-12-16T08:41:07.312345678Z \tat org.springframework.web.servlet.Frame',
  '2026-12-16T08:41:07.312345678Z workServlet.processRequest(FrameworkServlet.java:1022)',
  '2026-12-16T08:41:07.312345678Z \tat java.base/java.lang.Thread.run(Thread.java:1583)',
  '2026-12-16T08:41:07.400000000Z \x1b[2m2026-12-16T09:41:07.400+01:00\x1b[0m  INFO 18244 --- [order-service] [nio-8080-exec-8] c.a.o.web.OrderController : Order 4713 accepted',
);

/** Logback with packaging data, Suppressed and nested causes, "common frames omitted". */
export const suppressed = lines(
  'java.lang.IllegalStateException: Failed to close resources',
  '\tat com.acme.batch.ImportJob.run(ImportJob.java:51) ~[classes/:na]',
  '\tat org.springframework.batch.core.step.tasklet.TaskletStep$ChunkTransactionCallback.doInTransaction(TaskletStep.java:388) ~[spring-batch-core-5.1.0.jar:5.1.0]',
  '\tSuppressed: java.io.UncheckedIOException: close failed',
  '\t\tat com.acme.batch.CsvSource.close(CsvSource.java:77) ~[classes/:na]',
  '\t\t... 1 common frames omitted',
  '\tCaused by: java.io.IOException: Stream closed',
  '\t\tat java.base/java.io.BufferedReader.ensureOpen(BufferedReader.java:123) ~[na:na]',
  '\t\t... 2 common frames omitted',
  'Caused by: java.sql.SQLTransientConnectionException: HikariPool-1 - Connection is not available, request timed out after 30000ms.',
  '\tat com.zaxxer.hikari.pool.HikariPool.createTimeoutException(HikariPool.java:696) ~[HikariCP-5.0.1.jar:na]',
  '\t... 5 common frames omitted',
);

/** Spring context failure with a long nested bean message. */
export const beanCreation = lines(
  "org.springframework.beans.factory.UnsatisfiedDependencyException: Error creating bean with name 'orderController' defined in file [/app/classes/com/acme/orders/web/OrderController.class]: Unsatisfied dependency expressed through constructor parameter 0: Error creating bean with name 'orderService' defined in file [/app/classes/com/acme/orders/service/OrderService.class]: Unsatisfied dependency expressed through constructor parameter 1: No qualifying bean of type 'com.acme.billing.BillingClient' available: expected at least 1 bean which qualifies as autowire candidate. Dependency annotations: {}",
  '\tat org.springframework.beans.factory.support.ConstructorResolver.createArgumentArray(ConstructorResolver.java:795) ~[spring-beans-6.1.2.jar:6.1.2]',
  '\tat org.springframework.boot.SpringApplication.run(SpringApplication.java:1354) ~[spring-boot-3.2.1.jar:3.2.1]',
  '\tat com.acme.orders.OrderServiceApplication.main(OrderServiceApplication.java:10) ~[classes/:na]',
  "Caused by: org.springframework.beans.factory.NoSuchBeanDefinitionException: No qualifying bean of type 'com.acme.billing.BillingClient' available: expected at least 1 bean which qualifies as autowire candidate. Dependency annotations: {}",
  '\tat org.springframework.beans.factory.support.DefaultListableBeanFactory.raiseNoMatchingBeanFound(DefaultListableBeanFactory.java:1880) ~[spring-beans-6.1.2.jar:6.1.2]',
  '\t... 30 common frames omitted',
);

/** Spring Boot's circular reference report. */
export const beanCycle = lines(
  'org.springframework.beans.factory.BeanCurrentlyInCreationException: Error creating bean with name \'securityConfig\': Requested bean is currently in creation: Is there an unresolvable circular reference?',
  '\tat org.springframework.beans.factory.support.DefaultSingletonBeanRegistry.beforeSingletonCreation(DefaultSingletonBeanRegistry.java:355)',
);

/** jstack output: frames without an exception, lock notes, Native Method. */
export const threadDump = lines(
  '2026-12-16 09:42:10',
  'Full thread dump OpenJDK 64-Bit Server VM (21.0.2+13-LTS mixed mode, sharing):',
  '',
  '"scheduler-1" #31 [32003] prio=5 os_prio=31 cpu=12.40ms elapsed=200.10s tid=0x000000012a80c200 nid=32003 waiting for monitor entry  [0x000000016ff4e000]',
  '   java.lang.Thread.State: BLOCKED (on object monitor)',
  '\tat com.acme.orders.stock.PriceCache.refresh(PriceCache.java:64)',
  '\t- waiting to lock <0x000000070ff3a1b8> (a com.acme.orders.stock.PriceCache)',
  '\tat com.acme.orders.stock.StockLedger.rebalance(StockLedger.java:140)',
  '\t- locked <0x000000070ff2c4d0> (a com.acme.orders.stock.StockLedger)',
  '\tat org.springframework.scheduling.support.ScheduledMethodRunnable.run(ScheduledMethodRunnable.java:84)',
  '\tat java.base/java.lang.Thread.run(Thread.java:1583)',
  '',
  '"http-nio-8080-exec-1" #40 daemon prio=5 os_prio=31 cpu=1.20ms elapsed=200.00s tid=0x000000012b00a000 nid=0x7a03 waiting on condition  [0x0000000170a12000]',
  '   java.lang.Thread.State: WAITING (parking)',
  '\tat jdk.internal.misc.Unsafe.park(java.base@21.0.2/Native Method)',
  '\t- parking to wait for  <0x000000070fe2a2a0> (a java.util.concurrent.locks.AbstractQueuedSynchronizer$ConditionObject)',
  '\tat java.util.concurrent.locks.LockSupport.park(java.base@21.0.2/LockSupport.java:371)',
  '\tat org.apache.tomcat.util.threads.TaskQueue.take(TaskQueue.java:141)',
  '\tat java.base/java.lang.Thread.run(Thread.java:1583)',
);

/** Module prefixes, missing line numbers, "Exception in thread". */
export const javaModules = lines(
  'Exception in thread "main" java.lang.IllegalArgumentException: bad input',
  '\tat app//com.acme.cli.Main.parse(Main.java:12)',
  '\tat java.base/java.util.Optional.orElseThrow(Optional.java:403)',
  '\tat com.acme.cli.Main.main(Main.java)',
  '\tat java.base@21.0.2/jdk.internal.reflect.NativeMethodAccessorImpl.invoke0(Native Method)',
  '\tat com.acme.legacy.Old.call(Unknown Source)',
);

/** A message whose JSON body spans several lines, followed by frames. */
export const multilineMessage = lines(
  'com.acme.orders.client.RemoteCallException: POST /invoices failed with',
  '{',
  '  "error": "INTERNAL",',
  '  "retryable": false',
  '}',
  '\tat com.acme.orders.client.BillingClient.createInvoice(BillingClient.java:61)',
);

/** Ordinary log lines; no trace. */
export const noTrace = lines(
  '2026-12-16 09:40:00.000  INFO 18244 --- [main] c.a.o.OrderServiceApplication : Started in 3.2 seconds',
  '2026-12-16 09:41:00.000 ERROR 18244 --- [main] c.a.o.Job : Import failed: java.io.IOException: disk full',
  'just some text',
);

/** Two separate traces in one plain log, with ordinary lines around them. */
export const twoTraces = lines(
  '09:41:00 starting import',
  'java.io.FileNotFoundException: /data/in.csv (No such file or directory)',
  '\tat java.base/java.io.FileInputStream.open0(Native Method)',
  '\tat com.acme.batch.CsvSource.open(CsvSource.java:20)',
  '09:41:05 retrying',
  'java.lang.IllegalStateException: Import aborted',
  '\tat com.acme.batch.ImportJob.run(ImportJob.java:51)',
);

export const all = {
  springBoot, springBootEscaped, springBootCrlfAnsi, logstashEvent, grafanaJsonLines, grafanaPlainLines,
  kubectlPrefixed, suppressed, beanCreation, beanCycle, threadDump, javaModules, multilineMessage, noTrace, twoTraces,
};
