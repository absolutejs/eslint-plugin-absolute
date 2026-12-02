import { edenExplicitDateParsing } from "./rules/eden-explicit-date-parsing";
import { angularOneFeaturePerFile } from "./rules/angular-one-feature-per-file";
import { activeButtonHasAriaState } from "./rules/active-button-has-aria-state";
import { headingOrder } from "./rules/heading-order";
import { noNestedJSXReturn } from "./rules/no-nested-jsx-return";
import { noChainedTypeAssertions } from "./rules/no-chained-type-assertions";
import { noRawBrowserFetch } from "./rules/no-raw-browser-fetch";
import { noCycle } from "./rules/no-cycle";
import { explicitObjectTypes } from "./rules/explicit-object-types";
import { sortKeysFixable } from "./rules/sort-keys-fixable";
import { timestampWithTimezone } from "./rules/timestamp-with-timezone";
import { noTransitionCSSProperties } from "./rules/no-transition-cssproperties";
import { noExplicitReturnTypes } from "./rules/no-explicit-return-types";
import { maxJSXNesting } from "./rules/max-jsx-nesting";
import { seperateStyleFiles } from "./rules/seperate-style-files";
import { noUnnecessaryKey } from "./rules/no-unnecessary-key";
import { sortExports } from "./rules/sort-exports";
import { localizeReactProps } from "./rules/localize-react-props";
import { noOrNoneComponent } from "./rules/no-or-none-component";
import { noButtonNavigation } from "./rules/no-button-navigation";
import { noMultiStyleObjects } from "./rules/no-multi-style-objects";
import { noUselessCatch } from "./rules/no-useless-catch";
import { noUselessFunction } from "./rules/no-useless-function";
import { minVarLength } from "./rules/min-var-length";
import { maxDepthExtended } from "./rules/max-depth-extended";
import { springNamingConvention } from "./rules/spring-naming-convention";
import { inlineStyleLimit } from "./rules/inline-style-limit";
import { noInlineObjectTypes } from "./rules/no-inline-object-types";
import { noInlinePropTypes } from "./rules/no-inline-prop-types";
import { noNondeterministicRender } from "./rules/no-nondeterministic-render";
import { noRedundantTypeAnnotation } from "./rules/no-redundant-type-annotation";
import { noUnsafeSchemaTypes } from "./rules/no-unsafe-schema-types";
import { noImportMetaPath } from "./rules/no-import-meta-path";
import { noTrivialAlias } from "./rules/no-trivial-alias";
import { noUnnecessaryDiv } from "./rules/no-unnecessary-div";
import { preferInlineExports } from "./rules/prefer-inline-exports";
import { preferDrizzleQueryBuilders } from "./rules/prefer-drizzle-query-builders";
import { buttonIconIsHidden } from "./rules/button-icon-is-hidden";
import { iconButtonHasAccessibleName } from "./rules/icon-button-has-accessible-name";
import { templateSourceProcessor } from "./processors/template-source";
import { elysiaCompositionBoundaries } from "./rules/elysia-composition-boundaries";
import { elysiaNoResponseReturn } from "./rules/elysia-no-response-return";
import { elysiaRouteBoundaries } from "./rules/elysia-route-boundaries";
import { edenRequiresReactQuery } from "./rules/eden-requires-react-query";
import { loadingIndicatorHasAriaBusy } from "./rules/loading-indicator-has-aria-busy";
import { dialogHasFocusRestoration } from "./rules/dialog-has-focus-restoration";
import { modalHasFocusManagement } from "./rules/modal-has-focus-management";
import { progressbarHasState } from "./rules/progressbar-has-state";

export default {
	processors: {
		"template-source": templateSourceProcessor
	},
	rules: {
		"active-button-has-aria-state": activeButtonHasAriaState,
		"angular-one-feature-per-file": angularOneFeaturePerFile,
		"button-icon-is-hidden": buttonIconIsHidden,
		"dialog-has-focus-restoration": dialogHasFocusRestoration,
		"eden-explicit-date-parsing": edenExplicitDateParsing,
		"eden-requires-react-query": edenRequiresReactQuery,
		"elysia-composition-boundaries": elysiaCompositionBoundaries,
		"elysia-no-response-return": elysiaNoResponseReturn,
		"elysia-route-boundaries": elysiaRouteBoundaries,
		"explicit-object-types": explicitObjectTypes,
		"heading-order": headingOrder,
		"icon-button-has-accessible-name": iconButtonHasAccessibleName,
		"inline-style-limit": inlineStyleLimit,
		"loading-indicator-has-aria-busy": loadingIndicatorHasAriaBusy,
		"localize-react-props": localizeReactProps,
		"max-depth-extended": maxDepthExtended,
		"max-jsxnesting": maxJSXNesting,
		"min-var-length": minVarLength,
		"modal-has-focus-management": modalHasFocusManagement,
		"no-button-navigation": noButtonNavigation,
		"no-chained-type-assertions": noChainedTypeAssertions,
		"no-cycle": noCycle,
		"no-explicit-return-type": noExplicitReturnTypes,
		"no-import-meta-path": noImportMetaPath,
		"no-inline-object-types": noInlineObjectTypes,
		"no-inline-prop-types": noInlinePropTypes,
		"no-multi-style-objects": noMultiStyleObjects,
		"no-nested-jsx-return": noNestedJSXReturn,
		"no-nondeterministic-render": noNondeterministicRender,
		"no-or-none-component": noOrNoneComponent,
		"no-raw-browser-fetch": noRawBrowserFetch,
		"no-redundant-type-annotation": noRedundantTypeAnnotation,
		"no-transition-cssproperties": noTransitionCSSProperties,
		"no-trivial-alias": noTrivialAlias,
		"no-unnecessary-div": noUnnecessaryDiv,
		"no-unnecessary-key": noUnnecessaryKey,
		"no-unsafe-schema-types": noUnsafeSchemaTypes,
		"no-useless-catch": noUselessCatch,
		"no-useless-function": noUselessFunction,
		"prefer-drizzle-query-builders": preferDrizzleQueryBuilders,
		"prefer-inline-exports": preferInlineExports,
		"progressbar-has-state": progressbarHasState,
		"seperate-style-files": seperateStyleFiles,
		"sort-exports": sortExports,
		"sort-keys-fixable": sortKeysFixable,
		"spring-naming-convention": springNamingConvention,
		"timestamp-with-timezone": timestampWithTimezone
	}
};
