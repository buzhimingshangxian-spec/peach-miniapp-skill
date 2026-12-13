#!/usr/bin/env python3
"""Offline required-cost interval calculator. No network, purchase, or file writes.
Amounts are normalized annual totals in one currency; null means unknown.
Usage: python3 scripts/budget.py assets/budget-example.json
"""
import json
import sys
from decimal import Decimal, InvalidOperation
from pathlib import Path


def money(value):
    if isinstance(value, bool) or not isinstance(value, (str, int, float, Decimal)):
        raise ValueError('金额必须为非负数字或数字字符串')
    try:
        n = Decimal(str(value))
    except InvalidOperation as e:
        raise ValueError('金额格式错误') from e
    if not n.is_finite() or n < 0:
        raise ValueError('金额必须为有限非负数')
    return n


def bounds(value):
    if value is None:
        return None
    if not isinstance(value, list) or len(value) != 2:
        raise ValueError('年度金额必须为 [下限, 上限] 或 null')
    lo, hi = map(money, value)
    if lo > hi:
        raise ValueError('年度金额下限不能大于上限')
    return lo, hi


def fmt(value):
    return format(value, 'f')


def summarize(data):
    if not isinstance(data, dict) or not isinstance(data.get('currency'), str) or not data['currency'].strip():
        raise ValueError('必须指定统一币种 currency')
    items = data.get('items')
    if not isinstance(items, list):
        raise ValueError('items 必须为列表')
    names = set()
    for item in items:
        if not isinstance(item, dict) or not isinstance(item.get('name'), str) or not item['name'].strip():
            raise ValueError('每项必须有 name')
        if item['name'] in names:
            raise ValueError('存在重复项目名称，请核对是否重复计费')
        names.add(item['name'])
        if not isinstance(item.get('required'), bool):
            raise ValueError('每项必须明确 required: true 或 false')
        for year in ('year1', 'year2'):
            if year not in item:
                raise ValueError(f'每项必须明确 {year}，未知写 null')
            bounds(item[year])
    result = {'currency': data['currency'], 'note': '仅汇总输入中的年度金额区间；不是实时报价或购买授权。含未知、估算或未列费用时，不保证最终预算。'}
    for year in ('year1', 'year2'):
        limit = data.get('budget_' + year)
        limit = None if limit is None else money(limit)
        lo = hi = Decimal(0)
        unknown, optional, unverified = [], [], []
        for item in items:
            pair = bounds(item[year])
            if not item['required']:
                optional.append(item['name'])
                continue
            if pair is None:
                unknown.append(item['name'])
            else:
                lo += pair[0]
                hi += pair[1]
                if item.get('evidence') != 'VERIFIED_QUOTE':
                    unverified.append(item['name'])
        if limit is None:
            status = 'NO_LIMIT'
        elif lo > limit:
            status = 'LOWER_BOUND_OVER_LIMIT'
        elif unknown:
            status = 'INCOMPLETE'
        elif hi > limit:
            status = 'RANGE_MAY_EXCEED_LIMIT'
        elif unverified:
            status = 'ESTIMATED_WITHIN_LIMIT'
        else:
            status = 'INPUT_RANGE_WITHIN_LIMIT'
        result[year] = {'known_required_subtotal': [fmt(lo), fmt(hi)],
                        'required_total': None if unknown else [fmt(lo), fmt(hi)],
                        'unknown_required_items': unknown, 'unverified_required_items': unverified,
                        'optional_items_excluded': optional,
                        'budget': None if limit is None else fmt(limit), 'status': status}
    return result


def main():
    if len(sys.argv) != 2:
        print('Usage: python3 budget.py input.json', file=sys.stderr)
        return 2
    try:
        data = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'), parse_float=Decimal)
        print(json.dumps(summarize(data), ensure_ascii=False, indent=2))
        return 0
    except (OSError, ValueError, InvalidOperation, TypeError, KeyError) as exc:
        print(f'输入无效: {exc}', file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main())
