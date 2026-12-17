import type { Framework, TidyOptions } from './types';

interface Rule extends Framework {
  prefixes: string[];
}

const SPRING = '#6db33f';
const SERVER = '#f0a04b';
const JDK = '#a99cf0';
const DATA = '#bcae79';
const NET = '#4ec9b0';
const TEST = '#d7ba7d';
const OTHER = '#8a8a8a';

// First match wins, so more specific prefixes come first.
const RULES: Rule[] = [
  { id: 'spring-aop', name: 'Spring AOP', color: SPRING, prefixes: ['org.springframework.aop.', 'org.aspectj.'] },
  { id: 'spring-tx', name: 'Spring TX', color: SPRING, prefixes: ['org.springframework.transaction.'] },
  { id: 'spring-security', name: 'Spring Security', color: SPRING, prefixes: ['org.springframework.security.'] },
  { id: 'spring-data', name: 'Spring Data', color: SPRING, prefixes: ['org.springframework.data.', 'org.springframework.orm.', 'org.springframework.jdbc.', 'org.springframework.dao.'] },
  { id: 'spring-web', name: 'Spring Web', color: SPRING, prefixes: ['org.springframework.web.', 'org.springframework.http.'] },
  { id: 'spring-boot', name: 'Spring Boot', color: SPRING, prefixes: ['org.springframework.boot.'] },
  { id: 'spring-batch', name: 'Spring Batch', color: SPRING, prefixes: ['org.springframework.batch.'] },
  { id: 'spring-cloud', name: 'Spring Cloud', color: SPRING, prefixes: ['org.springframework.cloud.'] },
  { id: 'spring-kafka', name: 'Spring Kafka', color: SPRING, prefixes: ['org.springframework.kafka.'] },
  { id: 'spring', name: 'Spring', color: SPRING, prefixes: ['org.springframework.'] },
  { id: 'servlet', name: 'Servlet API', color: SERVER, prefixes: ['jakarta.servlet.', 'javax.servlet.'] },
  { id: 'tomcat', name: 'Tomcat', color: SERVER, prefixes: ['org.apache.catalina.', 'org.apache.coyote.', 'org.apache.tomcat.'] },
  { id: 'jetty', name: 'Jetty', color: SERVER, prefixes: ['org.eclipse.jetty.'] },
  { id: 'undertow', name: 'Undertow', color: SERVER, prefixes: ['io.undertow.'] },
  { id: 'netty', name: 'Netty', color: NET, prefixes: ['io.netty.'] },
  { id: 'reactor', name: 'Reactor', color: NET, prefixes: ['reactor.'] },
  { id: 'rxjava', name: 'RxJava', color: NET, prefixes: ['io.reactivex.'] },
  { id: 'vertx', name: 'Vert.x', color: NET, prefixes: ['io.vertx.'] },
  { id: 'quarkus', name: 'Quarkus', color: NET, prefixes: ['io.quarkus.', 'io.smallrye.', 'org.jboss.resteasy.'] },
  { id: 'micronaut', name: 'Micronaut', color: NET, prefixes: ['io.micronaut.'] },
  { id: 'grpc', name: 'gRPC', color: NET, prefixes: ['io.grpc.'] },
  { id: 'jersey', name: 'Jersey', color: NET, prefixes: ['org.glassfish.jersey.'] },
  { id: 'feign', name: 'Feign', color: NET, prefixes: ['feign.'] },
  { id: 'okhttp', name: 'OkHttp', color: NET, prefixes: ['okhttp3.', 'okio.'] },
  { id: 'apache-http', name: 'Apache HttpClient', color: NET, prefixes: ['org.apache.http.', 'org.apache.hc.'] },
  { id: 'resilience4j', name: 'Resilience4j', color: NET, prefixes: ['io.github.resilience4j.'] },
  { id: 'micrometer', name: 'Micrometer', color: NET, prefixes: ['io.micrometer.'] },
  { id: 'hibernate', name: 'Hibernate', color: DATA, prefixes: ['org.hibernate.'] },
  { id: 'jpa', name: 'Jakarta Persistence', color: DATA, prefixes: ['jakarta.persistence.', 'javax.persistence.'] },
  { id: 'hikari', name: 'HikariCP', color: DATA, prefixes: ['com.zaxxer.hikari.'] },
  { id: 'jdbc-driver', name: 'JDBC driver', color: DATA, prefixes: ['org.postgresql.', 'com.mysql.', 'org.mariadb.', 'oracle.jdbc.', 'com.microsoft.sqlserver.', 'org.h2.'] },
  { id: 'mybatis', name: 'MyBatis', color: DATA, prefixes: ['org.apache.ibatis.', 'org.mybatis.'] },
  { id: 'jooq', name: 'jOOQ', color: DATA, prefixes: ['org.jooq.'] },
  { id: 'kafka', name: 'Kafka', color: DATA, prefixes: ['org.apache.kafka.'] },
  { id: 'jackson', name: 'Jackson', color: DATA, prefixes: ['com.fasterxml.jackson.'] },
  { id: 'gson', name: 'Gson', color: DATA, prefixes: ['com.google.gson.'] },
  { id: 'guava', name: 'Guava', color: OTHER, prefixes: ['com.google.common.'] },
  { id: 'apache-commons', name: 'Apache Commons', color: OTHER, prefixes: ['org.apache.commons.'] },
  { id: 'logging', name: 'Logging', color: OTHER, prefixes: ['ch.qos.logback.', 'org.apache.logging.log4j.', 'org.slf4j.'] },
  { id: 'junit', name: 'JUnit', color: TEST, prefixes: ['org.junit.', 'junit.'] },
  { id: 'mockito', name: 'Mockito', color: TEST, prefixes: ['org.mockito.'] },
  { id: 'testng', name: 'TestNG', color: TEST, prefixes: ['org.testng.'] },
  { id: 'build-tools', name: 'Build tools', color: TEST, prefixes: ['org.apache.maven.', 'org.gradle.', 'worker.org.gradle.', 'com.intellij.rt.'] },
  { id: 'kotlin', name: 'Kotlin runtime', color: JDK, prefixes: ['kotlin.', 'kotlinx.'] },
  { id: 'groovy', name: 'Groovy runtime', color: JDK, prefixes: ['org.codehaus.groovy.', 'groovy.'] },
  { id: 'scala', name: 'Scala runtime', color: JDK, prefixes: ['scala.'] },
  { id: 'bytebuddy', name: 'Byte Buddy', color: JDK, prefixes: ['net.bytebuddy.'] },
  { id: 'jdk', name: 'JDK', color: JDK, prefixes: ['java.', 'javax.', 'jdk.', 'sun.', 'com.sun.'] },
];

export const PROXY: Framework = { id: 'proxy', name: 'Proxy', color: '#c586c0' };
export const LIBRARY: Framework = { id: 'library', name: 'Library', color: OTHER };
const CUSTOM_COLOR = '#9cdcfe';

const PROXY_RE = /\$\$|\$Proxy\d|^jdk\.proxy\d|GeneratedMethodAccessor\d|\$HibernateProxy\$/;

const matches = (cls: string, prefix: string) => cls.startsWith(prefix.endsWith('.') ? prefix : prefix + '.');

/** The framework a class belongs to, or null for your own code. */
export function detectFramework(className: string, options: TidyOptions = {}): Framework | null {
  const custom = options.frameworkPackages?.find((p) => matches(className, p));
  if (custom) return { id: 'custom', name: custom, color: CUSTOM_COLOR };
  if (PROXY_RE.test(className)) return PROXY;
  const own = options.ownPackages;
  if (own?.some((p) => matches(className, p))) return null;
  for (const rule of RULES) {
    if (rule.prefixes.some((p) => className.startsWith(p))) return { id: rule.id, name: rule.name, color: rule.color };
  }
  return own && own.length > 0 ? LIBRARY : null;
}

/** "org.springframework.web" → "o.s.w" */
export function shortenPackage(pkg: string): string {
  if (!pkg) return '';
  return pkg.split('.').map((s) => s.charAt(0)).join('.');
}
